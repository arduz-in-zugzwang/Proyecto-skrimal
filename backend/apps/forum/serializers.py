from rest_framework import serializers


class CreateCommentSerializer(serializers.Serializer):
    contenido = serializers.CharField(min_length=1, max_length=5000, allow_blank=False, trim_whitespace=True)

    def validate(self, attrs):
        if any(key in self.initial_data for key in ('parent', 'responde_a', 'id_coment_padre')):
            raise serializers.ValidationError('Solo se permiten comentarios sobre la publicación.')
        return attrs


class CreatePostSerializer(serializers.Serializer):
    materia = serializers.IntegerField(min_value=1)
    titulo = serializers.CharField(min_length=10, max_length=250, allow_blank=False, trim_whitespace=True)
    contenido = serializers.CharField(min_length=10, max_length=40000, allow_blank=False, trim_whitespace=True)


class CourseSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    nombre = serializers.CharField(source='name')
    area = serializers.CharField(source='academic_area.name')


class PostSerializer(serializers.Serializer):
    """Lo que muestra cada publicación: contenido, materia, autor y fecha."""
    id = serializers.IntegerField()
    titulo = serializers.CharField(source='last_title', allow_null=True)
    contenido = serializers.CharField(source='last_content')
    materia = CourseSerializer(source='course')
    autor = serializers.CharField(source='author.full_name')
    fecha = serializers.DateTimeField(source='published_at')


class CommentSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    contenido = serializers.CharField(source='last_content')
    autor = serializers.CharField(source='author.full_name')
    fecha = serializers.DateTimeField(source='published_at')
    responde_a = serializers.CharField(source='parent.author.full_name', default=None)


class PostDetailSerializer(PostSerializer):
    comentarios = serializers.SerializerMethodField()

    def get_comentarios(self, post):
        return CommentSerializer(self.context['comments'], many=True).data
