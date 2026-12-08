from django.conf import settings
from django.urls import path

urlpatterns = []

if settings.JWT_AVAILABLE:
    from .import_views import ImportView, VerifyImportView

    # Extensión del navegador: importación de notas leídas en UPBnet.
    urlpatterns += [
        path('academic-records/import/verify/', VerifyImportView.as_view()),
        path('academic-records/import/', ImportView.as_view()),
    ]
