"""Real loopback HTTP login/upload/review/reopen/report with a disposable database; no mocks."""
import argparse
import json
import os
import secrets
import sys
import tempfile
import threading
from pathlib import Path
from wsgiref.simple_server import make_server

import requests

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory(prefix="pcb-keras-http-") as temp:
        os.environ.update(DJANGO_SETTINGS_MODULE="config.settings", PCB_DB_PATH=str(Path(temp)/"db.sqlite3"), PCB_MEDIA_ROOT=str(Path(temp)/"media"))
        import django
        django.setup()
        from django.contrib.auth import get_user_model
        from django.core.management import call_command
        from django.core.wsgi import get_wsgi_application
        from django.db import connections
        from inspections.keras_detector import keras_detector
        from diagnose import annotate
        call_command("migrate", verbosity=0)
        password = secrets.token_urlsafe(24)
        get_user_model().objects.create_user("http-smoke", password=password)
        server = make_server("127.0.0.1", 0, get_wsgi_application())
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        base = f"http://127.0.0.1:{server.server_port}"
        report = {"status": "failed", "synthetic_predictions": False}
        try:
            with requests.Session() as client:
                client.headers["Referer"] = base + "/"
                token = client.get(base + "/api/session/", timeout=30).json()["data"]["csrf_token"]
                response = client.post(base + "/api/session/login/", json={"username":"http-smoke", "password":password}, headers={"X-CSRFToken":token}, timeout=30)
                response.raise_for_status()
                client.headers["X-CSRFToken"] = response.json()["data"]["csrf_token"]
                raw = (ROOT/"backend/samples/20085291_test.jpg").read_bytes()
                ref = (ROOT/"backend/samples/20085291_temp.jpg").read_bytes()
                response = client.post(base + "/api/inspections/", data={"detector":"keras", "batch_id":"real-http-smoke"}, files={"image":("board.jpg",raw,"image/jpeg"), "reference_image":("reference.jpg",ref,"image/jpeg")}, timeout=180)
                response.raise_for_status()
                assert response.status_code == 201
                item = response.json()["data"]
                report["inspection"] = item
                baseline = json.loads((ROOT/"experiments/keras_cpu/results-640-v2/20085291_test.json").read_text())
                from tools.parity import compare
                report["parity"] = compare(baseline["detections"], item["detections"])
                assert report["parity"]["passed"]
                annotate(raw,item["detections"],baseline["ground_truth"],args.output/"20085291-api-comparison.png","Real HTTP Keras inspection | red predictions / green labels")
                finding = item["detections"][0]
                response = client.post(base+f"/api/detections/{finding['id']}/reviews/", json={"decision":"confirmed", "comment":"Real HTTP smoke check"}, timeout=30)
                assert response.status_code == 201
                reopened = client.get(base+f"/api/inspections/{item['id']}/", timeout=30).json()["data"]
                assert reopened["detections"][0]["review_status"] == "confirmed"
                report["reopened"] = reopened
                history = client.get(base+"/api/inspections/?batch_id=real-http-smoke", timeout=30).json()
                assert history["pagination"]["count"] == 1
                response = client.get(base+f"/api/inspections/{item['id']}/report/", timeout=30)
                assert response.status_code == 200
                (args.output/"report.html").write_text(response.text, encoding="utf-8")
                report["status"] = "passed"
        finally:
            (args.output/"result.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
            server.shutdown(); server.server_close(); thread.join()
            keras_detector.close(); connections.close_all()
        print(report["status"], "real HTTP workflow; annotated image:", args.output/"20085291-api-comparison.png")


if __name__ == "__main__":
    main()
