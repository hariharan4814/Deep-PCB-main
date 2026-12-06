"""Compare frozen standalone Keras predictions with real Django multipart requests. No mocks."""
import argparse
import hashlib
import json
import os
import sys
import tempfile
import traceback
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
from tools.parity import compare, BOX_ATOL, CONF_ATOL


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path, default=ROOT / "experiments/keras_cpu/results-640-v2/summary.json")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        parser.error("Output exists; use a new filename to preserve evidence")
    baseline = json.loads(args.baseline.read_text(encoding="utf-8"))
    report = {"status": "failed", "baseline_sha256": hashlib.sha256(args.baseline.read_bytes()).hexdigest(),
              "box_atol_px": BOX_ATOL, "confidence_atol": CONF_ATOL, "matching": "one-to-one highest overlap within class", "results": []}
    with tempfile.TemporaryDirectory(prefix="pcb-keras-real-") as temp:
        os.environ.update(DJANGO_SETTINGS_MODULE="config.settings", PCB_DB_PATH=str(Path(temp)/"db.sqlite3"), PCB_MEDIA_ROOT=str(Path(temp)/"media"))
        import django
        django.setup()
        from django.contrib.auth import get_user_model
        from django.core.files.uploadedfile import SimpleUploadedFile
        from django.core.management import call_command
        from django.db import connections
        from rest_framework.test import APIClient
        from inspections.keras_detector import keras_detector
        try:
            assert baseline["status"] == "inference_completed"
            call_command("migrate", verbosity=0)
            client = APIClient(enforce_csrf_checks=True)
            client.force_login(get_user_model().objects.create_user("real-keras-verification"))
            csrf = client.get("/api/session/").json()["data"]["csrf_token"]
            health = client.get("/api/health/?detector=keras").json()
            report["health"] = health
            assert health["data"]["detector"]["available"], health
            for entry in baseline["samples"]:
                image_path = ROOT / entry["image"]
                raw = image_path.read_bytes()
                assert hashlib.sha256(raw).hexdigest() == entry["image_sha256"]
                for paired in [False, True]:
                    data = {"image": SimpleUploadedFile(image_path.name, raw), "detector": "keras", "batch_id": "real-keras-parity"}
                    if paired:
                        ref = image_path.with_name(image_path.name.replace("_test", "_temp"))
                        data["reference_image"] = SimpleUploadedFile(ref.name, ref.read_bytes())
                    response = client.post("/api/inspections/", data, format="multipart", HTTP_X_CSRFTOKEN=csrf)
                    assert response.status_code == 201, response.json()
                    actual = response.json()["data"]
                    assert actual["detector_name"] == "keras"
                    assert actual["model_info"]["sha256"] == baseline["model_sha256_before"]
                    assert actual["model_info"]["classes"] == baseline["class_names_from_training_source"]
                    for package, version in actual["model_info"]["environment"].items():
                        assert baseline["environment"][package] == version, package
                    assert actual["model_info"]["decoder"] == baseline["decoder"]
                    assert [actual["width"], actual["height"]] == [entry["width"], entry["height"]]
                    assert actual["image_sha256"] == entry["image_sha256"]
                    comparison = compare(entry["detections"], actual["detections"])
                    report["results"].append({"image": image_path.name, "with_reference": paired, "comparison": comparison, "api_response": actual})
                    print(image_path.name, "reference", paired, comparison["passed"], "box delta", comparison["max_box_abs_px"], "confidence delta", comparison["max_confidence_abs"], flush=True)
                    # Real review/reopen/report workflow on the persisted inference.
                    detection = actual["detections"][0]
                    reviewed = client.post(f"/api/detections/{detection['id']}/reviews/", {"decision": "confirmed", "comment": "Real Keras smoke verification"}, format="json", HTTP_X_CSRFTOKEN=csrf)
                    assert reviewed.status_code == 201
                    reopened = client.get(f"/api/inspections/{actual['id']}/").json()["data"]
                    assert reopened["detections"][0]["review_status"] == "confirmed"
                    assert reopened["detections"][0]["bbox_xyxy"] == detection["bbox_xyxy"]
                    assert client.get(f"/api/inspections/{actual['id']}/report/").status_code == 200
            report["status"] = "passed" if all(r["comparison"]["passed"] for r in report["results"]) else "failed"
            report["review_reopen_report"] = "passed"
        except Exception:
            report["failure"] = traceback.format_exc()
            traceback.print_exc()
        finally:
            keras_detector.close()
            connections.close_all()
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(report["status"], args.output)
    return 0 if report["status"] == "passed" else 2


if __name__ == "__main__":
    raise SystemExit(main())
