from django.urls import path

from .views import HomeSummaryView

urlpatterns = [
    path('home/summary/', HomeSummaryView.as_view(), name='home-summary'),
]
