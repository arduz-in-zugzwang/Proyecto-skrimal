from django.http import Http404
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import PostDetailSerializer, PostSerializer
from .services import visible_comments, visible_post, visible_posts


class ForumPostListView(APIView):
    """GET /api/v1/forum/posts/?materia=algoritmica: publicaciones, de la más reciente a la más antigua."""

    def get(self, request):
        posts = visible_posts(request.query_params.get('materia', ''))
        return Response(PostSerializer(posts, many=True).data)


class ForumPostDetailView(APIView):
    """GET /api/v1/forum/posts/<id>/: contenido completo y comentarios."""

    def get(self, request, pk):
        post = visible_post(pk)
        if post is None:
            raise Http404('La publicación no existe o fue eliminada.')
        return Response(PostDetailSerializer(post, context={'comments': visible_comments(post)}).data)
