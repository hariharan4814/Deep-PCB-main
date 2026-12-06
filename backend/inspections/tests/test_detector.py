"""Model-loader safeguards and parity comparator tests; no trained model substituted."""
import os
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from django.test import SimpleTestCase, override_settings
from PIL import Image

from inspections.detector import DASHBOARD_CLASSES, Detector, ModelUnavailable, PREDICT_SETTINGS, selected_model_path
from tools.parity import compare


class DetectorTests(SimpleTestCase):
    def test_lazy_load_reused_and_class_mapping_from_mocked_checkpoint(self):
        with tempfile.TemporaryDirectory(prefix="pcb-loader-test-") as temp:
            artifact = Path(temp) / "best.pt"; artifact.write_bytes(b"test-only-file-not-real-weights")
            model = Mock(); model.names = dict(DASHBOARD_CLASSES)
            loader = Mock(return_value=model); service = Detector()
            self.assertIsNone(service._model)
            with override_settings(PCB_MODEL_PATH=str(artifact)), patch.dict(sys.modules, {"ultralytics": SimpleNamespace(YOLO=loader)}):
                first, second = service.health(), service.health()
            self.assertTrue(first["available"]); self.assertEqual(first, second)
            self.assertEqual(loader.call_count, 1); model.to.assert_called_once_with("cpu")
            self.assertEqual(first["model"]["classes"], DASHBOARD_CLASSES)
            self.assertEqual(first["model"]["size_bytes"], artifact.stat().st_size)
            self.assertNotIn(temp, str(first))

    def test_generic_class_mapping_rejected_mocked_checkpoint(self):
        with tempfile.TemporaryDirectory(prefix="pcb-class-test-") as temp:
            artifact = Path(temp) / "best.pt"; artifact.write_bytes(b"test-only-file-not-real-weights")
            model = Mock(); model.names = {0:"person",1:"bicycle"}
            with override_settings(PCB_MODEL_PATH=str(artifact)), patch.dict(sys.modules, {"ultralytics": SimpleNamespace(YOLO=Mock(return_value=model))}):
                health = Detector().health()
            self.assertFalse(health["available"]); self.assertIn("checkpoint classes", health["message"])

    def test_load_failure_not_reported_as_ready_mocked_loader(self):
        with tempfile.TemporaryDirectory(prefix="pcb-corrupt-test-") as temp:
            artifact = Path(temp) / "best.pt"; artifact.write_bytes(b"corrupt-test-only")
            with override_settings(PCB_MODEL_PATH=str(artifact)), patch.dict(sys.modules, {"ultralytics": SimpleNamespace(YOLO=Mock(side_effect=ValueError("invalid checkpoint")))}), self.assertLogs("inspections.detector", level="ERROR"):
                self.assertFalse(Detector().health()["available"])

    def test_real_ultralytics_pil_loader_color_and_orientation_without_weights(self):
        from django.conf import settings
        os.environ.setdefault("YOLO_CONFIG_DIR", str(settings.BASE_DIR / "runtime/ultralytics"))
        from ultralytics.data.loaders import LoadPilAndNumpy
        image = Image.new("RGB", (96,64), (231,49,20))
        exif = image.getexif(); exif[274] = 6; image.info["exif"] = exif.tobytes()
        loaded = LoadPilAndNumpy(image).im0[0]
        self.assertEqual(loaded.shape, (64,96,3))
        self.assertEqual(loaded[0,0].tolist(), [20,49,231])

    def test_model_selection_matches_dashboard_preferred_then_mtime(self):
        with tempfile.TemporaryDirectory(prefix="pcb-selection-test-") as temp, override_settings(REPO_ROOT=Path(temp), PCB_MODEL_PATH=""):
            a = Path(temp) / "models/yolo_runs/a/weights/best.pt"; a.parent.mkdir(parents=True); a.write_bytes(b"test")
            b = Path(temp) / "models/yolo_runs/b/weights/best.pt"; b.parent.mkdir(parents=True); b.write_bytes(b"test")
            os.utime(a, (100,100)); os.utime(b, (200,200))
            self.assertEqual(selected_model_path(), b)
            preferred = Path(temp) / "models/final/pcb_fault_detector_best.pt"; preferred.parent.mkdir(parents=True); preferred.write_bytes(b"test")
            self.assertEqual(selected_model_path(), preferred)

    def test_lfs_and_keras_are_rejected_without_loading(self):
        with tempfile.TemporaryDirectory(prefix="pcb-pointer-test-") as temp:
            path = Path(temp) / "best.pt"; path.write_text("version https://git-lfs.github.com/spec/v1\noid sha256:abc\nsize 123\n")
            with override_settings(PCB_MODEL_PATH=str(path)):
                self.assertIn("Git LFS pointer", Detector().health()["message"])
            with override_settings(PCB_MODEL_PATH=str(Path(__file__).resolve().parents[3] / "models/pcb_yolov8_detector.keras")):
                self.assertFalse(Detector().health()["available"])

    def test_missing_explicit_model_does_not_fallback(self):
        with override_settings(PCB_MODEL_PATH="nonexistent-explicit.pt"):
            self.assertEqual(selected_model_path().name, "nonexistent-explicit.pt")
            with self.assertRaises(ModelUnavailable): Detector().predict(Image.new("RGB", (64,64)))

    def test_predict_call_preserves_pil_object_and_defaults_mocked_model(self):
        service = Detector(); model = Mock(); image = Image.new("RGB", (96,64))
        model.predict.return_value = [SimpleNamespace(boxes=None)]
        model.predictor.args = SimpleNamespace(); service._model = model; service._info = {}
        with patch.object(service, "_load"):
            rows, info = service.predict(image)
        self.assertEqual(rows, []); model.predict.assert_called_once_with(source=image, **PREDICT_SETTINGS)

    def test_lock_serializes_predictions_mocked_model(self):
        service = Detector(); state = {"active":0,"max":0}
        model = Mock(); model.predictor.args = SimpleNamespace()
        def slow_predict(**kwargs):
            state["active"] += 1; state["max"] = max(state["max"], state["active"])
            time.sleep(.02); state["active"] -= 1
            return [SimpleNamespace(boxes=None)]
        model.predict.side_effect = slow_predict; service._model = model; service._info = {}
        with patch.object(service, "_load"), ThreadPoolExecutor(max_workers=3) as pool:
            list(pool.map(service.predict, [Image.new("RGB", (32,32)) for _ in range(3)]))
        self.assertEqual(state["max"], 1)


class ParityMatcherTests(SimpleTestCase):
    def setUp(self):
        self.a = {"class_id":0,"class_name":"open","confidence":.8,"bbox_xyxy":[10.,10.,20.,20.]}
        self.b = {**self.a,"bbox_xyxy":[30.,30.,40.,40.]}

    def test_reordered_boxes_match_by_overlap(self):
        result = compare([self.a,self.b], [self.b,self.a])
        self.assertTrue(result["passed"]); self.assertEqual(result["max_box_abs_px"], 0)

    def test_coordinate_drift_is_not_hidden(self):
        changed = {**self.a,"bbox_xyxy":[10.01,10.,20.,20.]}
        self.assertFalse(compare([self.a],[changed])["passed"])

    def test_confidence_drift_is_not_hidden(self):
        self.assertFalse(compare([self.a],[{**self.a,"confidence":.80001}])["passed"])

    def test_non_finite_values_cannot_pass(self):
        with self.assertRaises(AssertionError): compare([self.a],[{**self.a,"confidence":float('nan')}])

    def test_class_and_count_mismatches_fail(self):
        with self.assertRaises(AssertionError): compare([self.a],[])
        with self.assertRaises(AssertionError): compare([self.a],[{**self.a,"class_id":1}])
