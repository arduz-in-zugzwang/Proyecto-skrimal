from django.urls import path

from .views import ForumPostDetailView, ForumPostListView, ForumCourseListView
from .views import ForumCommentCreateView, MyForumPostListView

urlpatterns = [
    path('forum/posts/<int:pk>/comments/', ForumCommentCreateView.as_view(), name='forum-create-comment'),
    path('forum/courses/', ForumCourseListView.as_view(), name='forum-courses'),
    path('forum/posts/', ForumPostListView.as_view(), name='forum-posts'),
    path('forum/posts/mine/', MyForumPostListView.as_view(), name='forum-my-posts'),
    path('forum/posts/<int:pk>/', ForumPostDetailView.as_view(), name='forum-post'),
]
