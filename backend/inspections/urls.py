from django.urls import path
from . import api

urlpatterns = [
    path("health/", api.HealthView.as_view()),
    path("session/", api.SessionView.as_view()),
    path("session/login/", api.LoginView.as_view()),
    path("session/logout/", api.LogoutView.as_view()),
    path("inspections/", api.InspectionListView.as_view()),
    path("inspections/<int:pk>/", api.InspectionDetailView.as_view()),
    path("inspections/<int:pk>/report/", api.report),
    path("detections/<int:pk>/reviews/", api.ReviewView.as_view()),
]
