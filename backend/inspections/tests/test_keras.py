"""MOCKED application/adapter tests; real model parity is experiments/keras_cpu/api_parity.py."""
import tempfile
from pathlib import Path
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient
from inspections.detector import InferenceFailed
from inspections.keras_detector import KerasDetector
from inspections.models import Inspection
from .test_api import image_bytes, upload, MOCK_ROWS, MOCK_INFO


class KerasAPITests(TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        setting = override_settings(MEDIA_ROOT=self.temp.name)
        setting.enable(); self.addCleanup(setting.disable)
        self.client = APIClient(enforce_csrf_checks=True)
        self.client.force_login(get_user_model().objects.create_user("keras-test"))
        token = self.client.get("/api/session/").json()["data"]["csrf_token"]
        self.client.credentials(HTTP_X_CSRFTOKEN=token)

    def post(self, **kwargs):
        return self.client.post("/api/inspections/", {"detector": "keras", "image": upload(image_bytes((640,640), "JPEG")), **kwargs}, format="multipart")

    def test_explicit_selection_preserves_exact_bytes_and_original_predictions(self):
        raw = image_bytes((640,640), "JPEG", orientation=6)
        with patch("inspections.services.keras_detector.predict_bytes", return_value=(MOCK_ROWS, MOCK_INFO)) as keras, patch("inspections.services.detector.predict") as ultra:
            response = self.post(image=upload(raw))
        self.assertEqual(response.status_code, 201)
        keras.assert_called_once_with(raw); ultra.assert_not_called()
        actual = response.json()["data"]
        self.assertEqual(actual["detector_name"], "keras")
        self.assertEqual(actual["model_info"]["sha256"], "mock-only")
        self.assertEqual(actual["detections"][0]["bbox_xyxy"], MOCK_ROWS[0]["bbox_xyxy"])

    def test_invalid_detector_rejected_for_upload_and_health(self):
        self.assertEqual(self.post(detector="automatic").status_code, 400)
        self.assertEqual(self.client.get("/api/health/?detector=automatic").status_code, 400)
        self.assertFalse(Inspection.objects.exists())

    def test_untested_dimensions_or_png_rejected_before_model_call(self):
        with patch("inspections.services.keras_detector.predict_bytes") as predict:
            for raw in [image_bytes((416,416),"JPEG"), image_bytes((640,640),"PNG")]:
                self.assertEqual(self.post(image=upload(raw)).status_code, 400)
            predict.assert_not_called()
        self.assertFalse(Inspection.objects.exists())

    def test_missing_runtime_503_and_safe_health(self):
        provider = KerasDetector()
        self.addCleanup(provider.close)
        with override_settings(PCB_KERAS_PYTHON=str(Path(self.temp.name)/"missing.exe")), patch("inspections.services.keras_detector", provider), patch("inspections.api.keras_detector", provider):
            health = self.client.get("/api/health/?detector=keras").json()
            self.assertFalse(health["data"]["detector"]["available"])
            self.assertNotIn(self.temp.name, str(health))
            response = self.post()
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["data"]["detector_name"], "keras")
        self.assertEqual(response.json()["data"]["status"], "failed")

    def test_keras_zero_and_failure_remain_distinct(self):
        with patch("inspections.services.keras_detector.predict_bytes", return_value=([], MOCK_INFO)):
            response = self.post()
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["data"]["detections"], [])
        with patch("inspections.services.keras_detector.predict_bytes", side_effect=InferenceFailed("Keras prediction failed")):
            response = self.post()
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json()["error"]["code"], "inference_failed")
        self.assertEqual(response.json()["data"]["detections"], [])

    def test_reference_is_display_only(self):
        raw = image_bytes((640,640), "JPEG")
        with patch("inspections.services.keras_detector.predict_bytes", return_value=(MOCK_ROWS, MOCK_INFO)) as predict:
            response = self.post(image=upload(raw), reference_image=upload(image_bytes((640,640))))
            self.assertEqual(response.status_code, 201)
            predict.assert_called_once_with(raw)
