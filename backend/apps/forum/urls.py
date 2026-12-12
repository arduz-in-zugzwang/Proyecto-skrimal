from django.urls import path

from .views import ForumPostDetailView, ForumPostListView, ForumCourseListView

urlpatterns = [
    path('forum/courses/', ForumCourseListView.as_view(), name='forum-courses'),
    path('forum/posts/', ForumPostListView.as_view(), name='forum-posts'),
    path('forum/posts/<int:pk>/', ForumPostDetailView.as_view(), name='forum-post'),
]
