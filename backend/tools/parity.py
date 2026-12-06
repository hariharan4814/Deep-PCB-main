"""Real multipart parity against a fixed baseline. No mocked inference."""
import argparse
import hashlib
import json
import math
import os
import sys
import tempfile
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parent
BOX_ATOL = 0.0001  # native pixels; fixed before any model comparison
CONF_ATOL = 0.000001


def overlap(a, b):
    intersection = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))
    union = (a[2]-a[0])*(a[3]-a[1]) + (b[2]-b[0])*(b[3]-b[1]) - intersection
    return intersection / union if union else float(a == b)


def compare(expected, actual):
    for row in [*expected, *actual]:
        if len(row["bbox_xyxy"]) != 4 or not all(math.isfinite(x) for x in [*row["bbox_xyxy"], row["confidence"]]):
            raise AssertionError("Invalid/non-finite detection values")
    if len(expected) != len(actual):
        raise AssertionError(f"Detection count mismatch: {len(expected)} vs {len(actual)}")
    unmatched_a, unmatched_b = set(range(len(expected))), set(range(len(actual)))
    maximum_box, maximum_conf = 0.0, 0.0
    matches = []
    while unmatched_a:
        pairs = [(overlap(expected[i]["bbox_xyxy"], actual[j]["bbox_xyxy"]), i, j)
                 for i in unmatched_a for j in unmatched_b if expected[i]["class_id"] == actual[j]["class_id"]]
        if not pairs:
            raise AssertionError("Class counts differ")
        iou, i, j = max(pairs)
        a, b = expected[i], actual[j]
        if a["class_name"] != b["class_name"]:
            raise AssertionError("Class names differ")
        delta_box = max(abs(x-y) for x, y in zip(a["bbox_xyxy"], b["bbox_xyxy"]))
        delta_conf = abs(a["confidence"] - b["confidence"])
        maximum_box, maximum_conf = max(maximum_box, delta_box), max(maximum_conf, delta_conf)
        matches.append({"baseline_index": i, "api_index": j, "iou": iou, "box_max_abs": delta_box, "confidence_abs": delta_conf})
        unmatched_a.remove(i); unmatched_b.remove(j)
    return {"passed": maximum_box <= BOX_ATOL and maximum_conf <= CONF_ATOL,
            "count": len(actual), "max_box_abs_px": maximum_box, "max_confidence_abs": maximum_conf, "matches": matches}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", default=str(BACKEND / "verification/baseline.json"))
    parser.add_argument("--output", default=str(BACKEND / "verification/parity.json"))
    args = parser.parse_args()
    output = Path(args.output)
    if output.exists():
        parser.error("Output exists: use a new filename.")
    baseline = json.loads(Path(args.baseline).read_text(encoding="utf-8"))
    report = {"status": "blocked", "baseline_sha256": hashlib.sha256(Path(args.baseline).read_bytes()).hexdigest(),
              "box_atol_px": BOX_ATOL, "confidence_atol": CONF_ATOL, "matching": "one-to-one highest remaining IoU within class", "results": []}
    if baseline["status"] != "captured":
        report["reason"] = "No real-model baseline available; parity was not run."
    else:
        sys.path.insert(0, str(BACKEND))
        with tempfile.TemporaryDirectory(prefix="pcb-real-parity-") as temp:
            os.environ["DJANGO_SETTINGS_MODULE"] = "config.settings"
            os.environ["PCB_DB_PATH"] = str(Path(temp) / "parity.sqlite3")
            os.environ["PCB_MEDIA_ROOT"] = str(Path(temp) / "media")
            import django
            django.setup()
            from django.contrib.auth import get_user_model
            from django.core.files.uploadedfile import SimpleUploadedFile
            from django.core.management import call_command
            from django.db import connections
            from rest_framework.test import APIClient
            from inspections.detector import environment_info
            try:
                if environment_info() != baseline["environment"]:
                    raise AssertionError("Environment differs from the fixed baseline")
                if not baseline["images"]:
                    raise AssertionError("Baseline contains no images")
                call_command("migrate", verbosity=0)
                user = get_user_model().objects.create_user("parity-check")
                client = APIClient(enforce_csrf_checks=True); client.force_login(user)
                csrf = client.get("/api/session/").json()["data"]["csrf_token"]
                for entry in baseline["images"]:
                    raw = (ROOT / entry["path"]).read_bytes()
                    if hashlib.sha256(raw).hexdigest() != entry["sha256"]:
                        raise AssertionError("Baseline image bytes changed")
                    for with_reference in [False, True]:
                        if with_reference and not entry.get("reference_path"):
                            raise AssertionError("A matching aligned reference is required for reference invariance verification")
                        data = {"image": SimpleUploadedFile(Path(entry["path"]).name, raw), "batch_id": "real-parity"}
                        if with_reference:
                            ref = ROOT / entry["reference_path"]
                            reference_bytes = ref.read_bytes()
                            if hashlib.sha256(reference_bytes).hexdigest() != entry["reference_sha256"]:
                                raise AssertionError("Baseline reference image bytes changed")
                            data["reference_image"] = SimpleUploadedFile(ref.name, reference_bytes)
                        response = client.post("/api/inspections/", data, format="multipart", HTTP_X_CSRFTOKEN=csrf)
                        if response.status_code != 201:
                            raise AssertionError(f"API returned {response.status_code}: {response.json()['error']}")
                        actual = response.json()["data"]
                        if actual["model_info"]["sha256"] != baseline["model"]["sha256"]:
                            raise AssertionError("Model checkpoint differs from baseline")
                        if actual["model_info"]["classes"] != baseline["model"]["classes"]:
                            raise AssertionError("Checkpoint class mapping differs from baseline")
                        expected_settings = {"conf": baseline["settings"]["confidence"], "iou": baseline["settings"]["iou"], "imgsz": baseline["settings"]["image_size"], "device": "cpu", "verbose": False}
                        if actual["model_info"]["settings"] != expected_settings or actual["model_info"]["effective_defaults"] != baseline["effective_defaults"]:
                            raise AssertionError("Prediction settings/defaults differ from baseline")
                        if actual["model_info"]["original_app_sha256"] != baseline["original_app_sha256"]:
                            raise AssertionError("Original application changed after baseline capture")
                        if [actual["width"], actual["height"]] != [entry["width"], entry["height"]] or actual["image_sha256"] != entry["sha256"]:
                            raise AssertionError("Input dimensions or bytes differ")
                        match = compare(entry["detections"], actual["detections"])
                        report["results"].append({"image": entry["path"], "with_reference": with_reference, "comparison": match, "api_detections": actual["detections"]})
                report["status"] = "passed" if all(row["comparison"]["passed"] for row in report["results"]) else "failed"
            except Exception as error:
                report["status"], report["reason"] = "failed", str(error)
            finally:
                connections.close_all()
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("x", encoding="utf-8") as stream:
        json.dump(report, stream, indent=2)
    print(report["status"], report.get("reason", ""), output)
    return 0 if report["status"] == "passed" else 2


if __name__ == "__main__":
    raise SystemExit(main())
