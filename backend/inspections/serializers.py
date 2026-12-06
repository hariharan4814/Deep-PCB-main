from rest_framework import serializers

from .images import decode_upload
from .models import Detection, Inspection, Review


class UploadSerializer(serializers.Serializer):
    detector = serializers.ChoiceField(choices=["ultralytics", "keras"], default="ultralytics")
    image = serializers.FileField()
    reference_image = serializers.FileField(required=False)
    batch_id = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")

    def validate(self, attrs):
        for field, target in [("image", "tested"), ("reference_image", "reference")]:
            if field in attrs:
                try:
                    attrs[target] = decode_upload(attrs[field])
                except serializers.ValidationError as error:
                    raise serializers.ValidationError({field: error.detail})
        if attrs.get("reference") and attrs["reference"]["image"].size != attrs["tested"]["image"].size:
            raise serializers.ValidationError({"reference_image": "Paired zoom requires equal dimensions and already aligned images."})
        if attrs["detector"] == "keras" and (attrs["tested"]["image"].size != (640, 640) or attrs["tested"]["extension"] != ".jpg"):
            raise serializers.ValidationError({"image": "Keras currently requires a 640 x 640 JPEG, matching the verified standalone input. No automatic cropping or resizing is applied."})
        return attrs


class ReviewSerializer(serializers.ModelSerializer):
    class Meta:
        model = Review
        fields = ["id", "decision", "corrected_class_id", "corrected_class_name", "comment", "reviewer_name", "created_at"]
        read_only_fields = ["id", "corrected_class_name", "reviewer_name", "created_at"]

    def validate(self, attrs):
        corrected = attrs.get("corrected_class_id")
        if attrs["decision"] == Review.Decision.CORRECTED:
            # Snapshot came from the checkpoint that produced this detection, never the current model.
            classes = self.context["detection"].inspection.model_info.get("classes", {})
            if corrected is None or str(corrected) not in classes:
                raise serializers.ValidationError({"corrected_class_id": "Choose a class from this inspection's verified checkpoint classes."})
            attrs["corrected_class_name"] = classes[str(corrected)]
        elif corrected is not None:
            raise serializers.ValidationError({"corrected_class_id": "Only a corrected decision may include a corrected class."})
        return attrs


class DetectionSerializer(serializers.ModelSerializer):
    bbox_xyxy = serializers.SerializerMethodField()
    review_status = serializers.SerializerMethodField()
    latest_review = serializers.SerializerMethodField()
    reviews = ReviewSerializer(many=True, read_only=True)

    class Meta:
        model = Detection
        fields = ["id", "class_id", "class_name", "confidence", "bbox_xyxy", "review_status", "latest_review", "reviews"]

    def get_bbox_xyxy(self, obj):
        return [obj.x_min, obj.y_min, obj.x_max, obj.y_max]

    def get_review_status(self, obj):
        reviews = list(obj.reviews.all())
        return reviews[0].decision if reviews else "pending"

    def get_latest_review(self, obj):
        reviews = list(obj.reviews.all())
        return ReviewSerializer(reviews[0]).data if reviews else None


class InspectionSerializer(serializers.ModelSerializer):
    detections = DetectionSerializer(many=True, read_only=True)
    image_url = serializers.ImageField(source="image", read_only=True)
    reference_image_url = serializers.ImageField(source="reference_image", read_only=True)
    display_image_url = serializers.ImageField(source="display_image", read_only=True)
    reference_display_image_url = serializers.ImageField(source="reference_display_image", read_only=True)

    class Meta:
        model = Inspection
        fields = ["id", "batch_id", "detector_name", "status", "image_url", "reference_image_url", "display_image_url", "reference_display_image_url",
                  "width", "height", "image_sha256", "reference_sha256", "created_at", "updated_at", "completed_at",
                  "model_info", "error_code", "error_message", "detections"]
