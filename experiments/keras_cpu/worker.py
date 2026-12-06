"""Private JSON-lines child process. TensorFlow stays outside Django's environment."""
import base64
import contextlib
import hashlib
import importlib.metadata
import json
import os
import platform
import sys
import time
import traceback
from pathlib import Path

HERE = Path(__file__).resolve().parent
os.environ.update(KERAS_BACKEND="tensorflow", CUDA_VISIBLE_DEVICES="-1",
                  KERAS_HOME=str(HERE / "runtime/keras"), TF_CPP_MIN_LOG_LEVEL="1")
EXPECTED_HASH = "71caf40688e0b57f61aa563ad3e83d5a8c7ed03f14fc442cd98c7f75a42c8046"


class Runtime:
    def __init__(self, path):
        import numpy as np
        import tensorflow as tf
        import keras
        import keras_cv
        from diagnose import source_classes
        tf.config.set_visible_devices([], "GPU")
        tf.config.threading.set_intra_op_parallelism_threads(2)
        tf.config.threading.set_inter_op_parallelism_threads(1)
        tf.config.optimizer.set_jit(False)
        self.tf, self.np = tf, np
        raw = path.read_bytes()
        sha = hashlib.sha256(raw).hexdigest()
        if sha != EXPECTED_HASH:
            raise ValueError("This Keras adapter supports only the diagnosed PCB archive (SHA-256 mismatch).")
        started = time.perf_counter()
        self.model = keras.models.load_model(str(path), compile=False, safe_mode=True)
        self.names = source_classes()
        if self.model.num_classes != 6 or self.model.bounding_box_format != "xyxy":
            raise ValueError("Unexpected Keras class count or coordinate format")
        self.resize = keras_cv.layers.JitteredResize(target_size=(640, 640), scale_factor=(1., 1.), bounding_box_format="xyxy")
        decoder = self.model.prediction_decoder.get_config()
        self.info = {"detector": "keras", "filename": path.name, "sha256": sha, "size_bytes": len(raw),
                     "classes": self.names, "class_mapping_source": "scripts/dataset_config.py + scripts/train.py (annotation ID minus one; names not embedded in archive)",
                     "environment": {"python": platform.python_version(), **{p: importlib.metadata.version(p) for p in ["tensorflow-cpu", "keras", "keras-cv", "numpy"]}},
                     "settings": {"device": "cpu", "imgsz": 640, "conf": decoder["confidence_threshold"], "iou": decoder["iou_threshold"], "max_detections": decoder["max_detections"]},
                     "decoder": decoder, "input": "640x640 JPEG; tf.image.decode_jpeg RGB; float32 0..255; original JitteredResize scale=1; no EXIF transpose; internal 1/255 rescaling",
                     "model_load_seconds": time.perf_counter()-started}

    def predict(self, raw):
        tf, np = self.tf, self.np
        native = tf.cast(tf.image.decode_jpeg(raw, channels=3), tf.float32)
        if tuple(native.shape) != (640, 640, 3):
            raise ValueError("Keras currently requires a 640x640 JPEG")
        # Same original validation transform and model call as the fixed standalone baseline.
        sample = self.resize({"images": native[None, ...], "bounding_boxes": {
            "boxes": tf.constant([[[0., 0., 640., 640.]]]), "classes": tf.constant([[0.]])}})
        start = time.perf_counter()
        decoded = {key: np.asarray(value) for key, value in self.model.predict(sample["images"], batch_size=1, verbose=0).items()}
        seconds = time.perf_counter()-start
        rows = []
        for box, cid, conf in zip(decoded["boxes"][0], decoded["classes"][0], decoded["confidence"][0]):
            if cid < 0:
                continue
            cid = int(cid)
            x1, y1, x2, y2 = map(float, box)
            if cid not in self.names or not np.isfinite([*box, conf]).all() or not (0 <= conf <= 1 and 0 <= x1 <= x2 <= 640 and 0 <= y1 <= y2 <= 640):
                raise ValueError("Invalid model output; predictions were not clipped or altered")
            rows.append({"class_id": cid, "class_name": self.names[cid], "confidence": float(conf), "bbox_xyxy": [x1, y1, x2, y2]})
        if len(rows) != int(decoded["num_detections"][0]):
            raise ValueError("Decoder count disagrees with valid slots")
        return {"detections": rows, "model": {**self.info, "inference_seconds": seconds}}


def main():
    runtime = None
    for line in sys.stdin:
        try:
            request = json.loads(line)
            # Libraries may print; reserve protocol stdout exclusively for framed JSON.
            with contextlib.redirect_stdout(sys.stderr):
                if runtime is None:
                    runtime = Runtime(Path(sys.argv[1]).resolve())
                if request["op"] == "health":
                    result = {"model": runtime.info}
                elif request["op"] == "predict":
                    result = runtime.predict(base64.b64decode(request["image"], validate=True))
                else:
                    raise ValueError("Unknown worker operation")
            response = {"ok": True, "result": result}
        except Exception:
            traceback.print_exc(file=sys.stderr)
            response = {"ok": False, "code": "model_unavailable" if runtime is None else "inference_failed"}
        print("PCB_JSON:" + json.dumps(response, allow_nan=False), flush=True)


if __name__ == "__main__":
    main()
