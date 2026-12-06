from django.contrib import admin
from .models import Detection, Inspection, Review


class ReadOnlyAdmin(admin.ModelAdmin):
    def get_readonly_fields(self, request, obj=None):
        return [field.name for field in self.model._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Inspection)
class InspectionAdmin(ReadOnlyAdmin):
    list_display = ["id", "batch_id", "status", "created_at", "width", "height"]
    list_filter = ["status"]
    search_fields = ["batch_id"]


@admin.register(Detection)
class DetectionAdmin(ReadOnlyAdmin):
    list_display = ["id", "inspection", "class_id", "class_name", "confidence"]


@admin.register(Review)
class ReviewAdmin(ReadOnlyAdmin):
    list_display = ["id", "detection", "decision", "corrected_class_name", "reviewer_name", "created_at"]
