from django.urls import path

from .views import AnnouncementListView, NotificationListView

urlpatterns = [
    path('announcements/', AnnouncementListView.as_view(), name='announcement-list'),
    path('notifications/', NotificationListView.as_view(), name='notification-list'),
]
