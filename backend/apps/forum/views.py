from django.http import Http404
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated

from .serializers import PostDetailSerializer, PostSerializer, CreatePostSerializer, CourseSerializer
from .services import visible_comments, visible_post, visible_posts, create_post, available_courses
from .services import create_comment, visible_posts_queryset
from .services import delete_post, edit_post
from .serializers import CreateCommentSerializer, CommentSerializer


class ForumCommentCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        active_code(request)
        form = CreateCommentSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        comment = create_comment(request.user, pk, **form.validated_data)
        return Response(CommentSerializer(comment).data, status=201)


def active_code(request):
    code = getattr(request, 'active_student_code', None)
    if code is None:
        raise PermissionDenied('No hay un código académico activo.')
    return code


class ForumCourseListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(CourseSerializer(available_courses(active_code(request)), many=True).data)


class ForumPostListView(APIView):
    permission_classes = [IsAuthenticated]
    """GET /api/v1/forum/posts/?materia=algoritmica: publicaciones, de la más reciente a la más antigua."""

    def get(self, request):
        posts = visible_posts(request.query_params.get('materia', ''))
        return Response(PostSerializer(posts, many=True).data)

    def post(self, request):
        code = active_code(request)
        form = CreatePostSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        post = create_post(request.user, code, **form.validated_data)
        return Response(PostSerializer(post).data, status=201)


class MyForumPostListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        posts = visible_posts_queryset().filter(
            author=request.user,
            origin_student_code=active_code(request),
        )
        return Response(PostSerializer(posts, many=True).data)


class ForumPostDetailView(APIView):
    """GET /api/v1/forum/posts/<id>/: contenido completo y comentarios."""

    def get(self, request, pk):
        post = visible_post(pk)
        if post is None:
            raise Http404('La publicación no existe o fue eliminada.')
        comments = visible_comments(post)
        if request.query_params.get('mis_comentarios') == '1':
            comments = comments.filter(author=request.user)
        return Response(PostDetailSerializer(post, context={'comments': comments}).data)

    def patch(self, request, pk):
        post = edit_post(request.user, active_code(request), pk, request.data)
        return Response(PostSerializer(post).data)

    def delete(self, request, pk):
        delete_post(request.user, active_code(request), pk)
        return Response(status=204)
