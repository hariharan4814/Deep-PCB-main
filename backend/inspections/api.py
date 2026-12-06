import logging

from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.shortcuts import get_object_or_404, render
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView, exception_handler as drf_exception_handler

from .detector import detector
from .keras_detector import keras_detector
from .models import Detection, Inspection
from .serializers import DetectionSerializer, InspectionSerializer, ReviewSerializer, UploadSerializer
from .services import create_inspection

logger = logging.getLogger(__name__)


def exception_handler(exc, context):
    response = drf_exception_handler(exc, context)
    if response is None:
        logger.error("Unhandled API failure", exc_info=(type(exc), exc, exc.__traceback__))
        return Response({"data": None, "error": {"code": "internal_error", "message": "Request failed. See the server log."}}, status=500)
    code = {400: "validation_error", 403: "forbidden", 404: "not_found", 405: "method_not_allowed", 415: "unsupported_media_type"}.get(response.status_code, "request_failed")
    details = response.data
    response.data = {"data": None, "error": {"code": code, "message": str(details.get("detail", "Request validation failed.")) if isinstance(details, dict) else "Request failed.", "details": details}}
    return response


def csrf_failure(request, reason=""):
    return JsonResponse({"data": None, "error": {"code": "csrf_failed", "message": "CSRF verification failed. Refresh the session token and try again."}}, status=403)


def queryset():
    return Inspection.objects.prefetch_related("detections__reviews")


class HealthView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        selected = request.query_params.get("detector", "ultralytics")
        if selected not in {"ultralytics", "keras"}:
            raise ValidationError({"detector": "Choose ultralytics or keras."})
        provider = keras_detector if selected == "keras" else detector
        return Response({"data": {"backend": "ok", "selected_detector": selected, "detector": provider.health()}, "error": None})


class SessionView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"data": {"authenticated": request.user.is_authenticated,
                                  "username": request.user.get_username() if request.user.is_authenticated else None,
                                  "csrf_token": get_token(request)}, "error": None})


class LoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        username = request.data.get("username", "")
        password = request.data.get("password", "")
        if not isinstance(username, str) or not isinstance(password, str):
            raise ValidationError("Username and password must be strings.")
        user = authenticate(request, username=username, password=password)
        if user is None:
            raise PermissionDenied("Invalid username or password.")
        login(request, user)
        return Response({"data": {"username": user.get_username(), "csrf_token": get_token(request)}, "error": None})


class LogoutView(APIView):
    def post(self, request):
        logout(request)
        return Response({"data": {"authenticated": False, "csrf_token": get_token(request)}, "error": None})


class HistoryPagination(PageNumberPagination):
    page_size = 10

    def get_paginated_response(self, data):
        return Response({"data": data, "pagination": {"count": self.page.paginator.count, "next": self.get_next_link(), "previous": self.get_previous_link()}, "error": None})


class InspectionListView(APIView):
    parser_classes = [MultiPartParser]

    def get(self, request):
        items = queryset()
        if "batch_id" in request.query_params:
            items = items.filter(batch_id=request.query_params["batch_id"])
        paginator = HistoryPagination()
        page = paginator.paginate_queryset(items, request)
        return paginator.get_paginated_response(InspectionSerializer(page, many=True, context={"request": request}).data)

    def post(self, request):
        serializer = UploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        inspection, error = create_inspection(serializer.validated_data)
        # Refresh prefetches and JSON keys just as GET does.
        saved = get_object_or_404(queryset(), pk=inspection.pk)
        data = InspectionSerializer(saved, context={"request": request}).data
        if error:
            status = error.pop("status")
            return Response({"data": data, "error": error}, status=status)
        return Response({"data": data, "error": None}, status=201)


class InspectionDetailView(APIView):
    def get(self, request, pk):
        return Response({"data": InspectionSerializer(get_object_or_404(queryset(), pk=pk), context={"request": request}).data, "error": None})


class ReviewView(APIView):
    def post(self, request, pk):
        detection = get_object_or_404(Detection.objects.select_related("inspection"), pk=pk)
        if detection.inspection.status != Inspection.Status.COMPLETED:
            raise ValidationError("Only completed inspections can be reviewed.")
        serializer = ReviewSerializer(data=request.data, context={"detection": detection})
        serializer.is_valid(raise_exception=True)
        serializer.save(detection=detection, reviewer=request.user, reviewer_name=request.user.get_username())
        return Response({"data": DetectionSerializer(detection).data, "error": None}, status=201)


@login_required
def report(request, pk):
    inspection = get_object_or_404(queryset(), pk=pk)
    return render(request, "report.html", {"inspection": InspectionSerializer(inspection).data})
