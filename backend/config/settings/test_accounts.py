"""Pruebas funcionales de cuentas en memoria cuando PostgreSQL no está accesible."""
from .base import *  # noqa: F403

DATABASES = {'default': {'ENGINE': 'django.db.backends.sqlite3', 'NAME': ':memory:'}}
# Las migraciones del foro y de notificaciones contienen SQL exclusivo de PostgreSQL.
INSTALLED_APPS = [
    app for app in INSTALLED_APPS if not app.startswith('apps.') or app in ('apps.accounts', 'apps.catalog')
]
