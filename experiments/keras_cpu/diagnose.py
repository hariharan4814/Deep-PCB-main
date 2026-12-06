"""Standalone real KerasCV PCB inference. Does not import or modify Django.

Example (from repository root):
experiments/keras_cpu/.venv/Scripts/python.exe experiments/keras_cpu/diagnose.py --size 640 --output experiments/keras_cpu/results-640
"""
import argparse
import ast
import hashlib
import importlib.metadata
import json
import os
import platform
import time
import traceback
import zipfile
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def source_classes():
    tree = ast.parse((ROOT / "scripts/dataset_config.py").read_text())
    raw = next(ast.literal_eval(node.value) for node in tree.body if isinstance(node, ast.Assign)
               and any(isinstance(target, ast.Name) and target.id == "CLASS_NAMES" for target in node.targets))
    return {int(key) - 1: value for key, value in raw.items()}


def overlap(a, b):
    intersection = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))
    union = max(0, a[2]-a[0])*max(0, a[3]-a[1]) + max(0, b[2]-b[0])*max(0, b[3]-b[1]) - intersection
    return intersection / union if union else 0.0


def compare_to_labels(predictions, labels):
    remaining_p, remaining_g = set(range(len(predictions))), set(range(len(labels)))
    matches = []
    while remaining_p and remaining_g:
        candidates = [(overlap(predictions[i]["bbox_xyxy"], labels[j]["bbox_xyxy"]), i, j)
                      for i in remaining_p for j in remaining_g if predictions[i]["class_id"] == labels[j]["class_id"]]
        if not candidates:
            break
        iou, i, j = max(candidates)
        if iou < 0.5:
            break
        matches.append({"prediction_index": i, "label_index": j, "iou": iou})
        remaining_p.remove(i); remaining_g.remove(j)
    best_by_label = []
    for index, gt in enumerate(labels):
        scores = [(overlap(p["bbox_xyxy"], gt["bbox_xyxy"]), i) for i, p in enumerate(predictions)]
        best = max(scores) if scores else None
        best_by_label.append({"label_index": index, "expected_class": gt["class_name"],
                              "best_iou_any_class": best[0] if best else 0,
                              "best_prediction_index": best[1] if best else None,
                              "best_prediction_class": predictions[best[1]]["class_name"] if best else None})
    return {"method": "one-to-one highest IoU, same class, IoU >= 0.5; smoke examples only",
            "matched_correct_class": len(matches), "unmatched_predictions": len(remaining_p), "unmatched_labels": len(remaining_g),
            "matches": matches, "best_overlap_per_label_ignoring_class": best_by_label}


def annotate(raw, predictions, labels, destination, title):
    from PIL import Image, ImageDraw, ImageFont
    source = Image.open(BytesIO(raw)).convert("RGB")
    width, height = source.size
    canvas = Image.new("RGB", (width * 2, height + 65), "white")
    canvas.paste(source, (0, 65)); canvas.paste(source, (width, 65))
    draw = ImageDraw.Draw(canvas)
    try:
        font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 15)
    except OSError:
        font = ImageFont.load_default()
    draw.text((10, 5), title, fill="black", font=font)
    draw.text((10, 30), f"PREDICTIONS (red): {len(predictions)}", fill="#b51f24", font=font)
    draw.text((width + 10, 30), f"GROUND TRUTH (green): {len(labels)}", fill="#007c3c", font=font)
    # Clipping is exclusively for drawing; JSON retains the unmodified decoded boxes.
    for rows, offset, color in [(predictions, 0, "#e3222a"), (labels, width, "#00964b")]:
        for i, row in enumerate(rows):
            x1, y1, x2, y2 = row["bbox_xyxy"]
            x1, x2 = min(max(x1, 0), width-1), min(max(x2, 0), width-1)
            y1, y2 = min(max(y1, 0), height-1), min(max(y2, 0), height-1)
            if x2 < x1 or y2 < y1:
                continue
            box = (x1+offset, y1+65, x2+offset, y2+65)
            draw.rectangle(box, outline=color, width=2)
            label = f"{i}: {row['class_name']}" + (f" {row['confidence']:.3f}" if "confidence" in row else "")
            tx, ty = min(x1+offset, offset+width-150), max(65, y1+45)
            extent = draw.textbbox((tx,ty), label, font=font)
            draw.rectangle(extent, fill="white"); draw.text((tx,ty), label, fill=color, font=font)
    canvas.save(destination)


def archive_details(model_path):
    with zipfile.ZipFile(model_path) as archive:
        meta = json.loads(archive.read("metadata.json"))
        config = json.loads(archive.read("config.json"))
        info = {"filename": model_path.name, "size_bytes": model_path.stat().st_size,
                "sha256": digest(model_path.read_bytes()), "metadata": meta, "config": config}
        import h5py
        with h5py.File(BytesIO(archive.read("model.weights.h5")), "r") as weights:
            info["weight_datasets"] = []
            info["optimizer_scalars"] = {}
            def visit(name, obj):
                if isinstance(obj, h5py.Dataset):
                    info["weight_datasets"].append({"path": name, "shape": list(obj.shape), "dtype": str(obj.dtype)})
                    if name.startswith("optimizer/") and obj.shape == ():
                        info["optimizer_scalars"][name] = obj[()].item()
            weights.visititems(visit)
        return info


def run(args, report):
    # Set before importing TensorFlow/Keras; no changes to user/global configuration.
    os.environ["KERAS_BACKEND"] = "tensorflow"
    os.environ["CUDA_VISIBLE_DEVICES"] = "-1"
    os.environ["KERAS_HOME"] = str(HERE / "runtime/keras")
    os.environ["TF_CPP_MIN_LOG_LEVEL"] = "1"
    import numpy as np
    import tensorflow as tf
    import keras
    import keras_cv  # registers archive's keras_cv> custom objects
    tf.config.set_visible_devices([], "GPU")
    tf.config.threading.set_intra_op_parallelism_threads(2)
    tf.config.threading.set_inter_op_parallelism_threads(1)
    tf.config.optimizer.set_jit(False)
    report["cpu_devices"] = [device.name for device in tf.config.list_physical_devices("CPU")]
    report["gpu_devices"] = [device.name for device in tf.config.get_visible_devices("GPU")]
    report["archive"] = archive_details(args.model)
    (args.output / "archive-inspection.json").write_text(json.dumps(report["archive"], indent=2), encoding="utf-8")
    report["stage"] = "load_model"
    started = time.perf_counter()
    model = keras.models.load_model(str(args.model.resolve()), compile=False, safe_mode=True)
    report["model_load_seconds"] = time.perf_counter() - started
    report["loaded"] = True
    report["model_class"] = type(model).__name__
    report["input_shape"] = str(model.input_shape)
    report["num_classes"] = int(model.num_classes)
    report["bounding_box_format"] = model.bounding_box_format
    report["decoder"] = model.prediction_decoder.get_config()
    report["rescaling_layers"] = [layer.get_config() for layer in model.backbone.layers if isinstance(layer, keras.layers.Rescaling)]
    if model.num_classes != 6 or model.bounding_box_format != "xyxy":
        raise RuntimeError("Checkpoint does not match the source six-class xyxy contract")
    resize = keras_cv.layers.JitteredResize(target_size=(args.size, args.size), scale_factor=(1.0,1.0), bounding_box_format="xyxy")
    names = source_classes()
    report["class_names_from_training_source"] = names
    report["preprocessing"] = {"decode": "tf.image.decode_jpeg(channels=3)", "dtype": "float32", "range": [0,255],
                               "resize": "original keras_cv.layers.JitteredResize", "target_size": args.size,
                               "scale_factor": [1.0,1.0], "external_normalization": False, "exif_transpose": False,
                               "notes": "Input size is an explicit experiment setting; archive accepts dynamic spatial dimensions."}
    print("Loaded", type(model).__name__, "in", round(report["model_load_seconds"],3), "seconds", flush=True)
    for image_path in args.images:
        report["stage"] = f"predict:{image_path.name}"
        raw = image_path.read_bytes()
        native = tf.cast(tf.image.decode_jpeg(raw, channels=3), tf.float32)
        height, width = map(int, native.shape[:2])
        # Keep the first diagnostic restricted to square samples, so the exact inverse is unambiguous.
        if width != args.size or height != args.size:
            raise ValueError("This diagnostic's native-coordinate comparison requires image dimensions equal to --size. Original JitteredResize can randomly crop larger inputs; a simple inverse scale would be wrong.")
        label_path = image_path.with_name(image_path.name.replace("_test.jpg", ".txt"))
        labels = []
        if label_path.exists():
            for line in label_path.read_text().splitlines():
                if not line.strip(): continue
                x1,y1,x2,y2,raw_id = map(int, line.split())
                cid = raw_id - 1
                if cid not in names or not (0 <= x1 < x2 <= width and 0 <= y1 < y2 <= height):
                    raise ValueError("Invalid label ID or native-image coordinates")
                labels.append({"annotation_class_id":raw_id,"class_id":cid,"class_name":names[cid],"bbox_xyxy":[x1,y1,x2,y2]})
        # Use dummy corner boxes to independently verify the original augmentation's coordinate transform.
        corners = tf.constant([[[0.,0.,float(width),float(height)]]], dtype=tf.float32)
        sample = resize({"images":native[None,...], "bounding_boxes":{"boxes":corners,"classes":tf.constant([[0.]])}})
        batch = sample["images"]
        dense_boxes = keras_cv.bounding_box.to_dense(sample["bounding_boxes"], max_boxes=32)
        transformed = np.asarray(dense_boxes["boxes"])[0,0].tolist()
        if not np.allclose(transformed,[0,0,args.size,args.size],rtol=0,atol=1e-4):
            raise ValueError(f"Unexpected original resize transform: {transformed}")
        started = time.perf_counter()
        prediction = model.predict(batch, batch_size=1, verbose=0)
        elapsed = time.perf_counter() - started
        decoded = {key:np.asarray(value) for key,value in prediction.items()}
        np.savez_compressed(args.output / f"{image_path.stem}-raw-decoded.npz", **decoded)
        raw_json = {key:value.tolist() for key,value in decoded.items()}
        boxes, classes, confidences = decoded["boxes"][0], decoded["classes"][0], decoded["confidence"][0]
        declared_count = int(decoded["num_detections"][0])
        detections = []
        issues = []
        for i,(box,cid,confidence) in enumerate(zip(boxes,classes,confidences)):
            if cid < 0: continue  # decoder pads invalid slots with -1
            cid = int(cid)
            if cid not in names or not np.isfinite([*box,float(confidence)]).all():
                raise ValueError("Unexpected model class ID or non-finite prediction")
            native_box = (box * np.asarray([width/args.size,height/args.size]*2)).tolist()
            if not (0<=native_box[0]<=native_box[2]<=width and 0<=native_box[1]<=native_box[3]<=height):
                issues.append({"prediction_index":len(detections),"issue":"outside native bounds or inverted box", "box":native_box})
            detections.append({"decoder_index":i,"class_id":cid,"class_name":names[cid],"confidence":float(confidence),
                               "bbox_input_xyxy":box.tolist(),"bbox_xyxy":native_box})
        if declared_count != len(detections):
            raise ValueError("num_detections disagrees with valid decoder slots")
        # Preserve undecoded head outputs too; these are not additional detections or extra NMS.
        head = {key:np.asarray(value) for key,value in model(batch,training=False).items()}
        np.savez_compressed(args.output / f"{image_path.stem}-raw-head.npz", **head)
        image_report = {"image":str(image_path.relative_to(ROOT)),"image_sha256":digest(raw), "width":width,"height":height,
                        "input_size":args.size,"input_tensor_shape":list(batch.shape),"input_range":[float(tf.reduce_min(batch)),float(tf.reduce_max(batch))],
                        "resize_corner_check":transformed,"inference_seconds":elapsed,"timing_note":"model.predict only; first image includes graph tracing; head diagnostic excluded",
                        "detection_count":len(detections),"label_count":len(labels),"detections":detections,"ground_truth":labels,
                        "coordinate_issues":issues,"raw_decoded":raw_json,
                        "raw_head_summary":{key:{"shape":list(value.shape),"min":float(value.min()),"max":float(value.max())} for key,value in head.items()},
                        "comparison":compare_to_labels(detections, labels)}
        annotation = args.output / f"{image_path.stem}-comparison.png"
        annotate(raw,detections,labels,annotation,f"{image_path.name} | real Keras checkpoint | input {args.size} | red predictions / green labels")
        image_report["comparison_image"] = str(annotation.relative_to(ROOT))
        (args.output / f"{image_path.stem}.json").write_text(json.dumps(image_report,indent=2),encoding="utf-8")
        report["samples"].append({key:value for key,value in image_report.items() if key not in {"raw_decoded"}})
        (args.output / "summary.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
        print(image_path.name, "detections",len(detections),"labels",len(labels),"same-class matches @0.5",image_report["comparison"]["matched_correct_class"],"seconds",round(elapsed,3),flush=True)
    report["status"] = "inference_completed"
    report["stage"] = "complete"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model",type=Path,default=ROOT/"models/pcb_yolov8_detector.keras")
    parser.add_argument("--size",type=int,choices=[416,640],default=640)
    parser.add_argument("--output",type=Path,required=True)
    parser.add_argument("images",nargs="*",type=Path)
    args = parser.parse_args()
    args.output = args.output.resolve()
    if args.output.exists(): parser.error("Output exists. Use a new directory to preserve earlier evidence.")
    args.output.mkdir(parents=True)
    args.images = [path.resolve() for path in (args.images or sorted((ROOT/"backend/samples").glob("*_test.jpg")))]
    report = {"status":"failed","loaded":False,"stage":"imports","samples":[],"created_at":datetime.now(timezone.utc).isoformat(),
              "environment":{"python":platform.python_version(),"platform":platform.platform()},"experiment_size":args.size,
              "model_sha256_before":digest(args.model.read_bytes())}
    for package in ["tensorflow-cpu","tensorflow","keras","keras-cv","numpy","Pillow","h5py"]:
        try: report["environment"][package] = importlib.metadata.version(package)
        except importlib.metadata.PackageNotFoundError: pass
    try:
        run(args, report)
    except Exception as error:
        report["error"] = str(error)
        (args.output/"failure.txt").write_text(traceback.format_exc(),encoding="utf-8")
        traceback.print_exc()
    finally:
        report["model_sha256_after"] = digest(args.model.read_bytes())
        (args.output/"summary.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
    return 0 if report["status"] == "inference_completed" else 2


if __name__ == "__main__":
    raise SystemExit(main())
