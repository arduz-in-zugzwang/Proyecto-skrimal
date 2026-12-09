from django.urls import path

from .views import ForumPostDetailView, ForumPostListView

urlpatterns = [
    path('forum/posts/', ForumPostListView.as_view(), name='forum-posts'),
    path('forum/posts/<int:pk>/', ForumPostDetailView.as_view(), name='forum-post'),
]
