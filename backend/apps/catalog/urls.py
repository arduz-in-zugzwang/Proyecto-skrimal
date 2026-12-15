from django.urls import path
from .views import ActiveCurriculumView, OfficialCurriculumPdfView

urlpatterns = [
    path('curriculum/active/', ActiveCurriculumView.as_view(), name='active-curriculum'),
    path('curriculum/official-pdf/', OfficialCurriculumPdfView.as_view(), name='official-curriculum-pdf'),
]
