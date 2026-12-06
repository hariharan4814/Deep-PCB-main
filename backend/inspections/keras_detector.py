"""Lazy local child-process adapter; no TensorFlow dependency in the Django venv."""
import atexit
import base64
import json
import os
import queue
import subprocess
import threading
from pathlib import Path

from django.conf import settings
from .detector import InferenceFailed, ModelUnavailable


class KerasDetector:
    def __init__(self):
        self._lock = threading.RLock()
        self._process = None
        self._log = None
        atexit.register(self.close)

    def close(self):
        with self._lock:
            if self._process:
                self._process.terminate()
                try:
                    self._process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    self._process.kill()
                    self._process.wait()
                for pipe in [self._process.stdin, self._process.stdout]:
                    pipe.close()
                self._process = None
            if self._log:
                self._log.close()
                self._log = None

    @staticmethod
    def _read(process, messages):
        for line in process.stdout:
            if line.startswith("PCB_JSON:"):
                messages.put(line[len("PCB_JSON:"):])
        messages.put(None)

    def _start(self):
        if self._process and self._process.poll() is None:
            return
        self.close()
        python = Path(settings.PCB_KERAS_PYTHON)
        model = Path(settings.PCB_KERAS_MODEL_PATH)
        if not python.is_absolute():
            python = settings.REPO_ROOT / python
        if not model.is_absolute():
            model = settings.REPO_ROOT / model
        if not python.is_file() or not model.is_file():
            raise ModelUnavailable("PCB Keras model or isolated Python environment unavailable. See experiments/keras_cpu/README.md.")
        runtime = settings.REPO_ROOT / "experiments/keras_cpu/runtime"
        runtime.mkdir(parents=True, exist_ok=True)
        self._log = (runtime / "worker.log").open("a", encoding="utf-8")
        try:
            self._process = subprocess.Popen(
                [str(python), "-u", str(runtime.parent / "worker.py"), str(model)],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self._log,
                text=True, encoding="utf-8", bufsize=1,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)
        except OSError as error:
            self.close()
            raise ModelUnavailable("Could not start the isolated Keras runtime. Check its setup and worker.log.") from error
        self._messages = queue.Queue()
        threading.Thread(target=self._read, args=(self._process, self._messages), daemon=True).start()

    def _request(self, request):
        with self._lock:
            self._start()
            try:
                self._process.stdin.write(json.dumps(request) + "\n")
                self._process.stdin.flush()
                line = self._messages.get(timeout=settings.PCB_KERAS_TIMEOUT)
                if line is None:
                    raise RuntimeError("Keras worker exited")
                response = json.loads(line)
            except (OSError, ValueError, RuntimeError, queue.Empty) as error:
                self.close()
                raise ModelUnavailable("Keras runtime stopped or timed out. See experiments/keras_cpu/runtime/worker.log.") from error
            if not response["ok"]:
                exception = ModelUnavailable if response["code"] == "model_unavailable" else InferenceFailed
                raise exception("Keras model loading or prediction failed. See experiments/keras_cpu/runtime/worker.log.")
            return response["result"]

    def health(self):
        try:
            return {"available": True, "state": "ready", **self._request({"op": "health"})}
        except (ModelUnavailable, InferenceFailed) as error:
            return {"available": False, "state": "unavailable", "message": str(error)}

    def predict_bytes(self, raw):
        result = self._request({"op": "predict", "image": base64.b64encode(raw).decode("ascii")})
        return result["detections"], result["model"]


keras_detector = KerasDetector()
