"""Crea publicaciones y comentarios de prueba para ver el foro (PB-13) en la base local.

Uso, desde la raíz del proyecto (después de seed_pb_accounts):
  python backend\\manage.py shell -c "exec(open('mock/preparar_foro_demo.py', encoding='utf-8').read())"

Se puede correr varias veces: no duplica nada. Solo para la base local de desarrollo.
"""
from datetime import timedelta

from django.utils import timezone

from apps.accounts.models import User
from apps.catalog.models import AcademicArea, Course
from apps.forum.models import CommentVersion, ForumComment, ForumPost, PostVersion

estudiantes = list(User.objects.filter(is_staff=False).order_by('pk')[:3])
if len(estudiantes) < 2:
    raise SystemExit('Primero corre: python backend\\manage.py seed_pb_accounts')
area, _ = AcademicArea.objects.get_or_create(name='Area demo')


def materia(codigo, nombre):
    return Course.objects.filter(name=nombre).first() or Course.objects.get_or_create(
        code=codigo, defaults={'name': nombre, 'credits': 4, 'academic_area': area})[0]


def codigo_origen(autor):
    codigo = autor.student_codes.filter(is_active=True).order_by('code').first()
    if codigo is None:
        raise SystemExit(f'El usuario {autor.ci} no tiene un código académico activo.')
    return codigo


def publicar(autor, curso, titulo, texto, dias_atras):
    if PostVersion.objects.filter(title=titulo).exists():
        post = PostVersion.objects.filter(title=titulo).first().post
        if post.origin_student_code_id is None:
            post.origin_student_code = codigo_origen(post.author)
            post.save(update_fields=['origin_student_code'])
        return post
    post = ForumPost.objects.create(author=autor, course=curso, origin_student_code=codigo_origen(autor))
    ForumPost.objects.filter(pk=post.pk).update(published_at=timezone.now() - timedelta(days=dias_atras))
    PostVersion.objects.create(post=post, title=titulo, content=texto, action_user=autor)
    return post


def comentar(post, autor, texto, padre=None):
    if CommentVersion.objects.filter(comment__post=post, content=texto).exists():
        return CommentVersion.objects.filter(comment__post=post, content=texto).first().comment
    comentario = ForumComment.objects.create(post=post, author=autor, parent=padre)
    CommentVersion.objects.create(comment=comentario, content=texto, action_user=autor)
    return comentario


a, b = estudiantes[0], estudiantes[1]
algoritmica = materia('DEMO-ALG2', 'Algorítmica II')
fisica = materia('DEMO-FIS1', 'Física I')

p1 = publicar(a, algoritmica, 'Apuntes para el parcial 2 de algorítmica con el ing Quispe.',
              'Les comparto este drive con ejercicios que daba el Ing. Quispe en sus prácticas.\n'
              'Temas: recursión, programación dinámica y árboles.\nEspero les ayude.', 0)
publicar(b, fisica, '¿Alguien tiene ejercicios resueltos de Física I?',
         'Busco ejercicios del primer parcial para practicar.', 2)
publicar(b, algoritmica, 'Link útil para algorítmica',
         'Esta página explica muy bien la programación dinámica.', 5)

primero = comentar(p1, b, 'Fue un material muy útil, gracias!')
comentar(p1, a, '¡De nada! Suerte en el parcial.', primero)

print('Foro demo listo: 3 publicaciones y 2 comentarios.')
