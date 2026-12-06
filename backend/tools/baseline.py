"""Run only the original dashboard functions (AST extraction avoids its top-level UI).

This file deliberately does not import the Django prediction service.
Existing output is never overwritten: a baseline stays fixed during debugging.
"""
import argparse
import ast
import hashlib
import importlib.metadata
import json
import os
import platform
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SETTINGS = {"confidence": 0.25, "iou": 0.70, "image_size": 416, "device": "cpu"}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def versions():
    info = {"python": platform.python_version(), "platform": platform.platform()}
    for package in ["ultralytics", "torch", "torchvision", "Pillow", "numpy"]:
        try:
            info[package] = importlib.metadata.version(package)
        except importlib.metadata.PackageNotFoundError:
            info[package] = "not installed"
    return info


def original_functions():
    path = ROOT / "app/streamlit_app.py"
    parsed = ast.parse(path.read_text(encoding="utf-8"))
    functions = [node for node in parsed.body if isinstance(node, ast.FunctionDef) and node.name in {"run_detection", "find_latest_best_model"}]
    scope = {"Path": Path, "Image": Image, "FINAL_MODEL_PATH": ROOT / "models/final/pcb_fault_detector_best.pt", "YOLO_RUNS_ROOT": ROOT / "models/yolo_runs"}
    exec(compile(ast.Module(body=functions, type_ignores=[]), str(path), "exec"), scope)
    names = next(ast.literal_eval(node.value) for node in parsed.body if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "CLASS_NAMES" for t in node.targets))
    return scope, names, digest(path.read_bytes())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", default=str(ROOT / "backend/verification/baseline.json"))
    parser.add_argument("images", nargs="*", type=Path)
    args = parser.parse_args()
    output = Path(args.output)
    if output.exists():
        parser.error("Output already exists. Use a new filename; do not overwrite a fixed baseline.")
    scope, names, app_hash = original_functions()
    configured = os.getenv("PCB_MODEL_PATH")
    path = Path(configured).expanduser() if configured else scope["find_latest_best_model"]()
    if path and not path.is_absolute():
        path = ROOT / path
    report = {"status": "blocked", "created_at": datetime.now(timezone.utc).isoformat(), "environment": versions(),
              "original_app_sha256": app_hash, "settings": SETTINGS, "input": "Image.open(BytesIO(exact_upload_bytes)).convert('RGB'); no EXIF transpose",
              "dashboard_classes_unverified": names, "model": None, "images": [], "reason": ""}
    paths = args.images or sorted((ROOT / "backend/samples").glob("*_test.jpg"))
    for image_path in paths:
        image_path = image_path.resolve()
        raw = image_path.read_bytes()
        with Image.open(BytesIO(raw)) as image:
            size = image.size
        label = image_path.with_name(image_path.name.replace("_test.jpg", ".txt"))
        reference = image_path.with_name(image_path.name.replace("_test.jpg", "_temp.jpg"))
        report["images"].append({"path": os.path.relpath(image_path, ROOT).replace('\\', '/'), "sha256": digest(raw),
                                 "width": size[0], "height": size[1], "label_boxes": len(label.read_text().splitlines()) if label.exists() else None,
                                 "reference_path": os.path.relpath(reference, ROOT).replace('\\', '/') if reference.exists() else None,
                                 "reference_sha256": digest(reference.read_bytes()) if reference.exists() else None,
                                 "detections": None})
    try:
        if report["environment"]["ultralytics"] != "8.3.40":
            raise RuntimeError("Install the pinned backend requirements before capturing a baseline (Ultralytics 8.3.40).")
        if not path or not path.is_file():
            raise RuntimeError("PCB-trained Ultralytics .pt weights missing. KerasCV archive is not the dashboard checkpoint.")
        if path.suffix.lower() != '.pt':
            raise RuntimeError("Expected the original PCB-trained Ultralytics .pt checkpoint.")
        raw = path.read_bytes()
        if raw.startswith(b"version https://git-lfs.github.com/spec/v1"):
            raise RuntimeError("Weights file is a Git LFS pointer.")
        report["model"] = {"path": os.path.relpath(path, ROOT).replace('\\', '/'), "size_bytes": len(raw), "sha256": digest(raw)}
        os.environ.setdefault("YOLO_CONFIG_DIR", str(ROOT / "backend/runtime/ultralytics"))
        os.environ.setdefault("YOLO_AUTOINSTALL", "false")
        from ultralytics import YOLO
        model = YOLO(str(path.resolve()))
        if model.names != names:
            raise RuntimeError("Checkpoint mapping differs from the existing dashboard; resolve before parity testing.")
        report["model"]["classes"] = model.names
        if not report["images"]:
            raise RuntimeError("No input images available.")
        for entry in report["images"]:
            image = Image.open(BytesIO((ROOT / entry["path"]).read_bytes())).convert("RGB")
            result = scope["run_detection"](model, image, **SETTINGS)
            entry["detections"] = []
            if result.boxes is not None:
                for box, conf, cid in zip(result.boxes.xyxy.cpu().tolist(), result.boxes.conf.cpu().tolist(), result.boxes.cls.cpu().tolist()):
                    entry["detections"].append({"class_id": int(cid), "class_name": model.names[int(cid)], "confidence": conf, "bbox_xyxy": box})
        report["effective_defaults"] = {k: vars(model.predictor.args).get(k) for k in ["rect", "half", "augment", "agnostic_nms", "max_det", "classes", "batch", "retina_masks"]}
        report["status"] = "captured"
    except Exception as error:
        report["reason"] = str(error)
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("x", encoding="utf-8") as stream:
        json.dump(report, stream, indent=2)
    print(report["status"], report["reason"], output)
    return 0 if report["status"] == "captured" else 2


if __name__ == "__main__":
    raise SystemExit(main())
