from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from django.conf import settings
from django.http import FileResponse
from django.utils.text import slugify
from pathlib import Path

from .services import get_curriculum_data
from .personal_curriculum import get_personal_curriculum


class ActiveCurriculumView(APIView):
    """Consulta la malla del código académico autenticado."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        student_code = getattr(request, 'active_student_code', None)
        if student_code is None:
            raise PermissionDenied('No hay un código académico activo para esta sesión.')

        data = (get_personal_curriculum(student_code) if request.query_params.get('personal') == '1'
                else get_curriculum_data(student_code.curriculum, student_code=student_code))
        response = Response(data)
        response['Cache-Control'] = 'no-store'
        return response


class OfficialCurriculumPdfView(APIView):
    """Entrega únicamente el PDF oficial de la malla del código activo."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        student_code = getattr(request, 'active_student_code', None)
        if student_code is None:
            raise PermissionDenied('No hay un código académico activo para esta sesión.')

        curriculum = student_code.curriculum
        directory = Path(settings.BASE_DIR) / 'media' / 'mallas'
        candidate = None
        if curriculum.pdf:
            stored_value = curriculum.pdf.replace('\\', '/')
            if stored_value.startswith('/media/'):
                stored_value = stored_value[len('/media/'):]
            stored_path = Path(stored_value)
            # El campo puede guardar una ruta desde MEDIA_ROOT o solo el nombre.
            if stored_path.is_absolute():
                candidate = stored_path.resolve()
            else:
                media_root = Path(settings.BASE_DIR) / 'media'
                candidate = (media_root / stored_path).resolve()
                if not candidate.is_file() and len(stored_path.parts) == 1:
                    candidate = (directory / stored_path.name).resolve()
            if directory.resolve() not in candidate.parents or not candidate.is_file():
                candidate = None
        if candidate is None:
            career_slug = slugify(curriculum.career.name)
            curriculum_slug = slugify(curriculum.name)
            demo_cartillas = {
                'demo-pb-sistemas': 'cartilla-ingenieria-de-sistemas-computacionales-2025.pdf',
                'plan-demo-sistemas': 'cartilla-ingenieria-de-sistemas-computacionales-2025.pdf',
                'demo-pb-ia': 'cartilla-ingenieria-de-inteligencia-artificial-2025.pdf',
                'plan-demo-inteligencia-artificial': 'cartilla-ingenieria-de-inteligencia-artificial-2025.pdf',
                'demo-pb-electronica': 'cartilla-ingenieria-electromecanica-2025.pdf',
                'plan-demo-electronica': 'cartilla-ingenieria-electromecanica-2025.pdf',
            }
            mapped_name = demo_cartillas.get(career_slug) or demo_cartillas.get(curriculum_slug)
            matches = ([path for path in directory.glob('*.pdf') if path.name.lower() == mapped_name]
                       if mapped_name else [path for path in directory.glob('*.pdf')
                                            if slugify(path.stem.removeprefix('Cartilla ').rsplit(' 2025', 1)[0])
                                            == career_slug])
            if len(matches) == 1:
                candidate = matches[0].resolve()

        if candidate is None or not candidate.is_file() or candidate.suffix.lower() != '.pdf':
            return Response({'detail': 'El PDF oficial de esta malla curricular no está disponible.'}, status=404)

        response = FileResponse(candidate.open('rb'), content_type='application/pdf')
        response['Content-Disposition'] = (
            f'attachment; filename="{candidate.name}"' if request.query_params.get('download') == '1'
            else f'inline; filename="{candidate.name}"'
        )
        response['Cache-Control'] = 'private, no-store'
        return response
