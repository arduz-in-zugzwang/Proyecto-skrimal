from django.urls import path
from .views import ActiveCurriculumView

urlpatterns = [path('curriculum/active/', ActiveCurriculumView.as_view(), name='active-curriculum'),]
