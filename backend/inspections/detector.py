"""CPU service reproducing app/streamlit_app.py:run_detection, without importing Streamlit."""
import hashlib
import importlib.metadata
import logging
import math
import os
import platform
import threading
from pathlib import Path

from django.conf import settings

logger = logging.getLogger(__name__)
# Verified against the local dashboard and its dataset conversion (raw ID minus 1).
# This is a compatibility check, never a substitute for checkpoint model.names.
DASHBOARD_CLASSES = {0: "open", 1: "short", 2: "mousebite", 3: "spur", 4: "copper", 5: "pin-hole"}
PREDICT_SETTINGS = {"conf": 0.25, "iou": 0.70, "imgsz": 416, "device": "cpu", "verbose": False}


class ModelUnavailable(Exception):
    pass


class InferenceFailed(Exception):
    pass


def sha256(path):
    with Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def selected_model_path():
    if settings.PCB_MODEL_PATH:
        path = Path(settings.PCB_MODEL_PATH).expanduser()
        return path if path.is_absolute() else settings.REPO_ROOT / path
    preferred = settings.REPO_ROOT / "models/final/pcb_fault_detector_best.pt"
    if preferred.exists():
        return preferred
    candidates = sorted((settings.REPO_ROOT / "models/yolo_runs").glob("*/weights/best.pt"),
                        key=lambda path: path.stat().st_mtime, reverse=True)
    return candidates[0] if candidates else preferred


def environment_info():
    info = {"python": platform.python_version(), "platform": platform.platform()}
    for name in ["ultralytics", "torch", "torchvision", "Pillow", "numpy"]:
        try:
            info[name] = importlib.metadata.version(name)
        except importlib.metadata.PackageNotFoundError:
            info[name] = "not installed"
    return info


class Detector:
    def __init__(self):
        self._lock = threading.RLock()
        self._model = None
        self._identity = None
        self._info = None

    def _load(self):
        path = selected_model_path()
        if not path.is_file():
            raise ModelUnavailable("PCB model unavailable: supply the trained Ultralytics best.pt checkpoint.")
        if path.suffix.lower() != ".pt":
            raise ModelUnavailable("PCB model unavailable: the dashboard requires Ultralytics .pt weights, not KerasCV.")
        with path.open("rb") as stream:
            if stream.read(200).startswith(b"version https://git-lfs.github.com/spec/v1"):
                raise ModelUnavailable("PCB model unavailable: the weights file is a Git LFS pointer, not model data.")
        stat = path.stat()
        identity = (str(path.resolve()), stat.st_size, stat.st_mtime_ns)
        if identity == self._identity and self._model is not None:
            return
        self._model = None
        self._identity = None
        # Keep Ultralytics runtime files inside the ignored local backend directory.
        os.environ.setdefault("YOLO_CONFIG_DIR", str(settings.BASE_DIR / "runtime/ultralytics"))
        os.environ.setdefault("YOLO_AUTOINSTALL", "false")
        try:
            if importlib.metadata.version("ultralytics") != "8.3.40":
                raise ModelUnavailable("PCB model unavailable: install the pinned backend dependencies to preserve PIL orientation behavior.")
            from ultralytics import YOLO
            model = YOLO(str(path.resolve()), task="detect")
            model.to("cpu")
            names = {int(key): str(value) for key, value in model.names.items()}
            if names != DASHBOARD_CLASSES:
                raise ModelUnavailable("PCB model unavailable: checkpoint classes do not match this dashboard's PCB class mapping.")
            self._info = {"filename": path.name, "sha256": sha256(path), "size_bytes": stat.st_size,
                          "classes": names, "environment": environment_info(),
                          "settings": dict(PREDICT_SETTINGS), "input": "PIL.Image RGB; native orientation; no EXIF transpose",
                          "original_app_sha256": sha256(settings.REPO_ROOT / "app/streamlit_app.py")}
            self._model = model
            self._identity = identity
        except ModelUnavailable:
            raise
        except Exception as error:
            logger.exception("PCB checkpoint could not load")
            raise ModelUnavailable("PCB model unavailable: checkpoint or CPU dependencies could not load. See server log.") from error

    def health(self):
        with self._lock:
            try:
                self._load()
                return {"available": True, "state": "loadable", "model": self._info,
                        "message": "PCB checkpoint loaded on CPU. Prediction success is recorded per inspection."}
            except (ModelUnavailable, OSError) as error:
                message = str(error) if isinstance(error, ModelUnavailable) else "PCB model unavailable: file cannot be read."
                return {"available": False, "state": "unavailable", "model": None, "message": message}

    def predict(self, image):
        # One load/prediction at a time per application process; no DB transaction here.
        with self._lock:
            try:
                self._load()
            except OSError as error:
                raise ModelUnavailable("PCB model unavailable: file cannot be read.") from error
            try:
                result = self._model.predict(source=image, **PREDICT_SETTINGS)[0]
                rows = []
                if result.boxes is not None:
                    for box, confidence, class_id in zip(result.boxes.xyxy.cpu().tolist(),
                                                         result.boxes.conf.cpu().tolist(), result.boxes.cls.cpu().tolist()):
                        cid = int(class_id)
                        values = [*box, confidence]
                        if not all(math.isfinite(value) for value in values):
                            raise ValueError("Non-finite model output")
                        if not (0 <= box[0] <= box[2] <= image.width and 0 <= box[1] <= box[3] <= image.height and 0 <= confidence <= 1):
                            raise ValueError("Model output is outside native image bounds")
                        rows.append({"class_id": cid, "class_name": self._model.names[cid],
                                     "confidence": confidence, "bbox_xyxy": box})
                info = dict(self._info)
                args = vars(self._model.predictor.args)
                info["effective_defaults"] = {key: args.get(key) for key in
                    ["rect", "half", "augment", "agnostic_nms", "max_det", "classes", "batch", "retina_masks"]}
                return rows, info
            except Exception as error:
                logger.exception("PCB prediction failed")
                raise InferenceFailed("CPU inference failed. See the server log; no detections were committed.") from error


detector = Detector()
