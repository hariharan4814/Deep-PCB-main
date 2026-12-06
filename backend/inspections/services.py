import logging
import threading

from django.core.files.base import ContentFile
from django.db import transaction
from django.utils import timezone

from .detector import InferenceFailed, ModelUnavailable, detector
from .keras_detector import keras_detector
from .images import display_png
from .models import Detection, Inspection

logger = logging.getLogger(__name__)
prediction_lock = threading.Lock()  # One CPU prediction at a time across both providers.


def create_inspection(validated):
    tested = validated["tested"]
    reference = validated.get("reference")
    inspection = Inspection(batch_id=validated.get("batch_id", ""), detector_name=validated.get("detector", "ultralytics"),
                            width=tested["image"].width, height=tested["image"].height,
                            image_sha256=tested["sha256"], reference_sha256=reference["sha256"] if reference else "")
    saved_files = []
    try:
        entries = [("image", tested["raw"], "original" + tested["extension"]),
                   ("display_image", display_png(tested["image"]), "display.png")]
        if reference:
            entries += [("reference_image", reference["raw"], "reference" + reference["extension"]),
                        ("reference_display_image", display_png(reference["image"]), "reference-display.png")]
        for field, raw, name in entries:
            stored = getattr(inspection, field)
            stored.save(name, ContentFile(raw), save=False)
            saved_files.append(stored)
        inspection.save()
    except Exception:
        for stored in saved_files:
            stored.storage.delete(stored.name)
        raise
    try:
        with prediction_lock:
            if inspection.detector_name == "keras":
                rows, info = keras_detector.predict_bytes(tested["raw"])
            else:
                rows, info = detector.predict(tested["image"])
        detections = [Detection(inspection=inspection, class_id=row["class_id"], class_name=row["class_name"],
                                confidence=row["confidence"], x_min=row["bbox_xyxy"][0], y_min=row["bbox_xyxy"][1],
                                x_max=row["bbox_xyxy"][2], y_max=row["bbox_xyxy"][3]) for row in rows]
        # All findings and the completed transition commit together; inference ran above.
        with transaction.atomic():
            Detection.objects.bulk_create(detections)
            inspection.model_info = info
            inspection.status = Inspection.Status.COMPLETED
            inspection.completed_at = timezone.now()
            inspection.save(update_fields=["model_info", "status", "completed_at", "updated_at"])
        return inspection, None
    except Exception as error:
        if isinstance(error, ModelUnavailable):
            code, message, status = "model_unavailable", str(error), 503
        elif isinstance(error, InferenceFailed):
            code, message, status = "inference_failed", str(error), 500
        else:
            logger.exception("Inspection processing/persistence failed")
            code, message, status = "processing_failed", "Inspection processing failed; no detections were committed.", 500
        Inspection.objects.filter(pk=inspection.pk).update(status=Inspection.Status.FAILED, error_code=code,
                                                          error_message=message, updated_at=timezone.now())
        inspection.refresh_from_db()
        return inspection, {"code": code, "message": message, "status": status}
