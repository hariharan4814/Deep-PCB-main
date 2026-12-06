"""Isolated, disposable browser test server. Never used by manage.py/runserver.

--mock-predictions explicitly enables synthetic findings for testing UI behavior.
The banner and batch identify these as test fixtures, never real model output.
"""
import argparse
import os
import secrets
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch
from contextlib import ExitStack

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mock-predictions", action="store_true")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="pcb-ui-test-") as temp, ExitStack() as stack:
        os.environ["DJANGO_SETTINGS_MODULE"] = "config.settings"
        os.environ["PCB_DB_PATH"] = str(Path(temp) / "test.sqlite3")
        os.environ["PCB_MEDIA_ROOT"] = str(Path(temp) / "media")
        import django
        django.setup()
        from django.contrib.auth import get_user_model
        from django.core.management import call_command
        from django.core.wsgi import get_wsgi_application
        from django.contrib.staticfiles.handlers import StaticFilesHandler
        from django.db import connections
        from wsgiref.simple_server import make_server
        from inspections.tests.test_api import MOCK_INFO
        call_command("migrate", verbosity=0)
        password = secrets.token_urlsafe(18)
        get_user_model().objects.create_user("ui-test", password=password)
        if args.mock_predictions:
            rows = [{"class_id":0,"class_name":"open","confidence":.912345678,"bbox_xyxy":[100.5,80.25,160.75,130.5]},
                    {"class_id":3,"class_name":"spur","confidence":.83456789,"bbox_xyxy":[310.5,280.25,350.75,325.5]}]
            stack.enter_context(patch("inspections.services.detector.predict", return_value=(rows, MOCK_INFO)))
            stack.enter_context(patch("inspections.api.detector.health", return_value={"available":False,"state":"test_fixture","model":None,
                "message":"APPLICATION TEST ONLY: synthetic detections enabled in disposable test database. These are not model predictions."}))
        print("Disposable browser test at http://127.0.0.1:8001/", flush=True)
        print("Username: ui-test", flush=True)
        print("Temporary password:", password, flush=True)
        print("Mock predictions:", args.mock_predictions, flush=True)
        try:
            with make_server("127.0.0.1", 8001, StaticFilesHandler(get_wsgi_application())) as server:
                server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            connections.close_all()


if __name__ == "__main__":
    main()
