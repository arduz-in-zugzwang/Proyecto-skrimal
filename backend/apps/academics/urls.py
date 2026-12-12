from django.conf import settings
from django.urls import path

urlpatterns = []

if settings.JWT_AVAILABLE:
    from .import_views import ImportView, VerifyImportView
    from .views import ActiveCourseDetailView, ActiveGradesView, PerformanceView

    urlpatterns += [
        path('academic-records/grades/active/', ActiveGradesView.as_view()),
        path('academic-records/performance/active/', PerformanceView.as_view()),
        path('curriculum/active/courses/<int:curriculum_course_id>/', ActiveCourseDetailView.as_view(),
             name='active-course-detail'),
        # Extensión del navegador: importación de notas leídas en UPBnet.
        path('academic-records/import/verify/', VerifyImportView.as_view()),
        path('academic-records/import/', ImportView.as_view()),
    ]
