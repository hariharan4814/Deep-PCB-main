"""Application tests: inference is MOCKED except explicit missing-checkpoint tests.

These tests cannot establish detector parity. See tools/baseline.py and tools/parity.py.
"""
import hashlib
import tempfile
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, connection, transaction
from django.test import TestCase, TransactionTestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from inspections.detector import DASHBOARD_CLASSES, InferenceFailed
from inspections.models import Detection, Inspection, Review

MOCK_ROWS = [{"class_id": 0, "class_name": "open", "confidence": 0.941234529,
              "bbox_xyxy": [10.25, 8.125, 42.75, 30.5]}]
MOCK_INFO = {"filename": "MOCK-NOT-A-MODEL.pt", "sha256": "mock-only", "classes": {str(k): v for k, v in DASHBOARD_CLASSES.items()}, "settings": {"device": "cpu"}, "test_only": True}


def image_bytes(size=(96, 64), fmt="PNG", color=(231, 49, 20), orientation=None):
    image = Image.new("RGB", size, color)
    buffer = BytesIO()
    kwargs = {}
    if orientation:
        exif = image.getexif(); exif[274] = orientation; kwargs["exif"] = exif
    image.save(buffer, format=fmt, **kwargs)
    return buffer.getvalue()


def upload(raw=None, name="test.png"):
    return SimpleUploadedFile(name, raw if raw is not None else image_bytes(), content_type="image/png")


class APITests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username="inspector", password="test-only-password")

    def setUp(self):
        self.media = tempfile.TemporaryDirectory(prefix="pcb-api-test-")
        self.addCleanup(self.media.cleanup)
        settings = override_settings(MEDIA_ROOT=self.media.name)
        settings.enable(); self.addCleanup(settings.disable)
        self.client = APIClient(enforce_csrf_checks=True)
        self.client.force_login(self.user)
        token = self.client.get("/api/session/").json()["data"]["csrf_token"]
        self.client.credentials(HTTP_X_CSRFTOKEN=token)

    def create(self, **kwargs):
        data = {"image": upload(), "batch_id": "board-1", **kwargs}
        with patch("inspections.services.detector.predict", return_value=(MOCK_ROWS, MOCK_INFO)):
            return self.client.post("/api/inspections/", data, format="multipart")

    def test_multipart_save_raw_values_and_original_bytes(self):
        raw = image_bytes()
        response = self.create(image=upload(raw))
        self.assertEqual(response.status_code, 201)
        body = response.json()["data"]
        self.assertEqual(body["status"], "completed")
        self.assertEqual(body["width"], 96); self.assertEqual(body["height"], 64)
        self.assertEqual(body["image_sha256"], hashlib.sha256(raw).hexdigest())
        row = body["detections"][0]
        for key, value in MOCK_ROWS[0].items():
            self.assertEqual(row[key], value)
        self.assertEqual(row["review_status"], "pending")
        stored = Inspection.objects.get(pk=body["id"])
        with stored.image.open("rb") as stream:
            self.assertEqual(stream.read(), raw)
        self.assertTrue(body["image_url"].startswith("http://testserver/media/"))

    def test_zero_detections_is_completed(self):
        with patch("inspections.services.detector.predict", return_value=([], MOCK_INFO)):
            response = self.client.post("/api/inspections/", {"image": upload()}, format="multipart")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["data"]["detections"], [])
        self.assertEqual(response.json()["data"]["status"], "completed")

    def test_missing_weights_503_real_service_and_server_still_healthy(self):
        with override_settings(PCB_MODEL_PATH=str(Path(self.media.name) / "missing.pt")):
            health = self.client.get("/api/health/")
            response = self.client.post("/api/inspections/", {"image": upload()}, format="multipart")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json()["data"]["backend"], "ok")
        self.assertFalse(health.json()["data"]["detector"]["available"])
        self.assertNotIn(self.media.name, str(health.json()))
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["error"]["code"], "model_unavailable")
        self.assertEqual(response.json()["data"]["status"], "failed")
        self.assertEqual(Detection.objects.count(), 0)

    def test_inference_failure_is_distinct_and_retained(self):
        with patch("inspections.services.detector.predict", side_effect=InferenceFailed("CPU inference failed.")):
            response = self.client.post("/api/inspections/", {"image": upload()}, format="multipart")
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json()["error"]["code"], "inference_failed")
        self.assertEqual(Inspection.objects.get().status, "failed")
        self.assertTrue(Inspection.objects.get().image.storage.exists(Inspection.objects.get().image.name))

    def test_atomic_detection_commit_rolls_back_partial_insert(self):
        real_bulk = Detection.objects.bulk_create
        def partial_then_fail(rows):
            real_bulk(rows[:1])
            raise RuntimeError("simulated persistence failure")
        with patch("inspections.services.detector.predict", return_value=(MOCK_ROWS * 2, MOCK_INFO)), patch("inspections.services.Detection.objects.bulk_create", side_effect=partial_then_fail), self.assertLogs("inspections.services", level="ERROR"):
            response = self.client.post("/api/inspections/", {"image": upload()}, format="multipart")
        self.assertEqual(response.status_code, 500)
        self.assertEqual(Detection.objects.count(), 0)
        inspection = Inspection.objects.get()
        self.assertEqual(inspection.status, "failed"); self.assertIsNone(inspection.completed_at)

    def test_storage_failure_cleans_created_files(self):
        with patch("inspections.services.Inspection.save", side_effect=OSError("simulated disk failure")), self.assertLogs("inspections.api", level="ERROR"):
            response = self.client.post("/api/inspections/", {"image": upload()}, format="multipart")
        self.assertEqual(response.status_code, 500)
        self.assertEqual(Inspection.objects.count(), 0)
        self.assertFalse(any(p.is_file() for p in Path(self.media.name).rglob("*")))

    def test_reference_never_changes_model_input(self):
        raw = image_bytes(color=(209, 31, 73))
        captured = []
        def infer(image):
            captured.append((image.mode, image.size, image.tobytes()))
            return MOCK_ROWS, MOCK_INFO
        with patch("inspections.services.detector.predict", side_effect=infer):
            a = self.client.post("/api/inspections/", {"image": upload(raw)}, format="multipart")
            b = self.client.post("/api/inspections/", {"image": upload(raw), "reference_image": upload(image_bytes(color=(0, 120, 10)))}, format="multipart")
        self.assertEqual(a.status_code, 201); self.assertEqual(b.status_code, 201)
        self.assertEqual(captured[0], captured[1]); self.assertEqual(captured[0][0], "RGB")

    def test_exif_native_orientation_and_display_copy(self):
        raw = image_bytes(size=(96, 64), fmt="JPEG", orientation=6)
        with patch("inspections.services.detector.predict", return_value=([], MOCK_INFO)) as predict:
            response = self.client.post("/api/inspections/", {"image": upload(raw, "rotated.jpg")}, format="multipart")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(predict.call_args.args[0].size, (96, 64))
        with Image.open(Inspection.objects.get().display_image.path) as image:
            self.assertEqual(image.size, (96, 64)); self.assertIsNone(image.getexif().get(274))

    def test_invalid_inputs_create_no_records(self):
        cases = [{}, {"image": upload(b"not an image")}, {"image": upload(image_bytes(fmt="GIF"), "fake.png")},
                 {"image": upload(), "reference_image": upload(image_bytes(size=(20, 30)))},
                 {"image": upload(), "batch_id": "x" * 121}]
        for data in cases:
            with self.subTest(fields=list(data)):
                response = self.client.post("/api/inspections/", data, format="multipart")
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json()["error"]["code"], "validation_error")
        self.assertEqual(Inspection.objects.count(), 0)

    @override_settings(PCB_MAX_UPLOAD_BYTES=10)
    def test_upload_limit(self):
        self.assertEqual(self.client.post("/api/inspections/", {"image": upload()}, format="multipart").status_code, 400)

    @override_settings(PCB_MAX_IMAGE_PIXELS=100)
    def test_pixel_limit(self):
        self.assertEqual(self.client.post("/api/inspections/", {"image": upload()}, format="multipart").status_code, 400)

    def test_truncated_image_is_rejected(self):
        self.assertEqual(self.client.post("/api/inspections/", {"image": upload(image_bytes(fmt="JPEG")[:100])}, format="multipart").status_code, 400)

    def test_windows_javascript_mime_type(self):
        import mimetypes
        self.assertEqual(mimetypes.guess_type("demo.js")[0], "text/javascript")

    def test_history_pagination_filter_and_reopen(self):
        ids = [self.create(batch_id="a" if i % 2 else "b").json()["data"]["id"] for i in range(12)]
        page = self.client.get("/api/inspections/").json()
        self.assertEqual(page["pagination"]["count"], 12); self.assertEqual(len(page["data"]), 10)
        self.assertEqual(page["data"][0]["id"], ids[-1]); self.assertTrue(page["pagination"]["next"])
        self.assertEqual(self.client.get("/api/inspections/?batch_id=a").json()["pagination"]["count"], 6)
        self.assertEqual(self.client.get(f"/api/inspections/{ids[0]}/").json()["data"]["id"], ids[0])

    def test_reviews_preserve_prediction_and_audit_identity(self):
        item = self.create().json()["data"]; d = item["detections"][0]
        url = f"/api/detections/{d['id']}/reviews/"
        for decision in ["confirmed", "rejected", "corrected"]:
            data = {"decision": decision, "comment": "Checked visually"}
            if decision == "corrected": data["corrected_class_id"] = 2
            response = self.client.post(url, data, format="json")
            self.assertEqual(response.status_code, 201)
        saved = self.client.get(f"/api/inspections/{item['id']}/").json()["data"]["detections"][0]
        for key in ["class_id", "class_name", "confidence", "bbox_xyxy"]: self.assertEqual(d[key], saved[key])
        self.assertEqual(saved["review_status"], "corrected"); self.assertEqual(len(saved["reviews"]), 3)
        self.assertEqual(saved["latest_review"]["corrected_class_name"], "mousebite")
        self.assertEqual(saved["latest_review"]["reviewer_name"], "inspector")
        self.assertEqual(Review.objects.first().reviewer, self.user)

    def test_invalid_reviews_and_no_update_endpoint(self):
        d = self.create().json()["data"]["detections"][0]
        url = f"/api/detections/{d['id']}/reviews/"
        for payload in [{"decision":"corrected"}, {"decision":"corrected","corrected_class_id":99},
                        {"decision":"confirmed","corrected_class_id":1}, {"decision":"maybe"},
                        {"decision":"confirmed","comment":"x"*2001}]:
            self.assertEqual(self.client.post(url, payload, format="json").status_code, 400)
        self.assertEqual(self.client.patch(url, {"class_name":"changed"}, format="json").status_code, 405)
        self.assertEqual(Review.objects.count(), 0)

    def test_database_and_model_enforce_prediction_immutability(self):
        self.create(); detection = Detection.objects.get(); detection.class_name = "changed"
        with self.assertRaises(ValueError): detection.save()
        with self.assertRaises(IntegrityError), transaction.atomic(): Detection.objects.filter(pk=detection.pk).update(class_name="changed")
        detection.refresh_from_db(); self.assertEqual(detection.class_name, "open")

    def test_report_escapes_comments_and_displays_original_and_review(self):
        item = self.create().json()["data"]; did = item["detections"][0]["id"]
        self.client.post(f"/api/detections/{did}/reviews/", {"decision":"corrected","corrected_class_id":1,"comment":"<script>alert(1)</script>"}, format="json")
        report = self.client.get(f"/api/inspections/{item['id']}/report/")
        self.assertEqual(report.status_code, 200)
        self.assertContains(report, "open"); self.assertContains(report, "short")
        self.assertNotContains(report, "<script>alert(1)</script>"); self.assertContains(report, "&lt;script&gt;")

    def test_session_login_csrf_authentication_flow(self):
        client = APIClient(enforce_csrf_checks=True)
        self.assertEqual(client.get("/api/inspections/").status_code, 403)
        self.assertEqual(client.post("/api/session/login/", {"username":"inspector","password":"test-only-password"}, format="json").status_code, 403)
        token = client.get("/api/session/").json()["data"]["csrf_token"]
        login = client.post("/api/session/login/", {"username":"inspector","password":"test-only-password"}, format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(login.status_code, 200)
        self.assertEqual(client.get("/api/inspections/").status_code, 200)
        self.assertEqual(client.post("/api/inspections/", {"image":upload()}, format="multipart").status_code, 403)
        logout = client.post("/api/session/logout/", {}, format="json", HTTP_X_CSRFTOKEN=login.json()["data"]["csrf_token"])
        self.assertEqual(logout.status_code, 200); self.assertEqual(client.get("/api/inspections/").status_code, 403)

    @override_settings(CORS_ALLOWED_ORIGINS=["http://localhost:5173"], CSRF_TRUSTED_ORIGINS=["http://localhost:5173"])
    def test_configured_cors_and_untrusted_origin(self):
        allowed = self.client.get("/api/session/", HTTP_ORIGIN="http://localhost:5173")
        self.assertEqual(allowed["Access-Control-Allow-Origin"], "http://localhost:5173")
        self.assertEqual(allowed["Access-Control-Allow-Credentials"], "true")
        blocked = self.client.post("/api/inspections/", {"image":upload()}, format="multipart", HTTP_ORIGIN="http://untrusted.invalid")
        self.assertEqual(blocked.status_code, 403)


class TransactionBoundaryTests(TransactionTestCase):
    def test_inference_runs_outside_database_transaction(self):
        user = get_user_model().objects.create_user("transaction-test")
        client = APIClient(); client.force_login(user)
        def infer(image):
            self.assertFalse(connection.in_atomic_block)
            return [], MOCK_INFO
        with tempfile.TemporaryDirectory(prefix="pcb-transaction-test-") as temp, override_settings(MEDIA_ROOT=temp), patch("inspections.services.detector.predict", side_effect=infer):
            self.assertEqual(client.post("/api/inspections/", {"image":upload()}, format="multipart").status_code, 201)
