from pathlib import Path
from uuid import uuid4

from django.conf import settings
from django.db import models


def image_path(instance, filename):
    return f"inspections/{uuid4().hex}{Path(filename).suffix.lower()}"


class Inspection(models.Model):
    class Status(models.TextChoices):
        PROCESSING = "processing", "Processing"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"

    batch_id = models.CharField(max_length=120, blank=True, db_index=True)
    detector_name = models.CharField(max_length=20, default="ultralytics", choices=[("ultralytics", "Ultralytics"), ("keras", "KerasCV")])
    image = models.ImageField(upload_to=image_path)
    reference_image = models.ImageField(upload_to=image_path, blank=True)
    display_image = models.ImageField(upload_to=image_path)
    reference_display_image = models.ImageField(upload_to=image_path, blank=True)
    width = models.PositiveIntegerField()
    height = models.PositiveIntegerField()
    image_sha256 = models.CharField(max_length=64)
    reference_sha256 = models.CharField(max_length=64, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PROCESSING)
    model_info = models.JSONField(default=dict)
    error_code = models.CharField(max_length=40, blank=True)
    error_message = models.CharField(max_length=240, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"Inspection {self.pk} ({self.status})"


class Detection(models.Model):
    inspection = models.ForeignKey(Inspection, related_name="detections", on_delete=models.CASCADE)
    class_id = models.PositiveIntegerField()
    class_name = models.CharField(max_length=80)
    confidence = models.FloatField()
    x_min = models.FloatField()
    y_min = models.FloatField()
    x_max = models.FloatField()
    y_max = models.FloatField()

    class Meta:
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(condition=models.Q(confidence__gte=0, confidence__lte=1), name="confidence_range"),
            models.CheckConstraint(condition=models.Q(x_min__gte=0, y_min__gte=0, x_max__gte=models.F("x_min"), y_max__gte=models.F("y_min")), name="valid_box"),
        ]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValueError("Original predictions are immutable. Add a Review instead.")
        return super().save(*args, **kwargs)


class Review(models.Model):
    class Decision(models.TextChoices):
        CONFIRMED = "confirmed", "Confirmed"
        REJECTED = "rejected", "Rejected"
        CORRECTED = "corrected", "Corrected"

    detection = models.ForeignKey(Detection, related_name="reviews", on_delete=models.CASCADE)
    decision = models.CharField(max_length=12, choices=Decision.choices)
    corrected_class_id = models.PositiveIntegerField(null=True, blank=True)
    corrected_class_name = models.CharField(max_length=80, blank=True)
    comment = models.TextField(blank=True, max_length=2000)
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    reviewer_name = models.CharField(max_length=150, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [models.CheckConstraint(
            condition=(models.Q(decision="corrected", corrected_class_id__isnull=False) |
                       models.Q(decision__in=["confirmed", "rejected"], corrected_class_id__isnull=True, corrected_class_name="")),
            name="review_correction_required")]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValueError("Reviews are append-only.")
        return super().save(*args, **kwargs)
