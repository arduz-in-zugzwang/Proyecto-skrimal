from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa

DEBUG = False

if not JWT_AVAILABLE:
    raise ImproperlyConfigured('Instala las dependencias JWT de backend/requirements.txt.')

CSRF_COOKIE_SECURE = True
SESSION_COOKIE_SECURE = True
SECURE_SSL_REDIRECT = True

SIMPLE_JWT = {**SIMPLE_JWT, 'SIGNING_KEY': env('JWT_SIGNING_KEY')}
