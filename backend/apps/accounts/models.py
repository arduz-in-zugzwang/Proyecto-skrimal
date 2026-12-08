from django.contrib.auth.base_user import AbstractBaseUser
from django.contrib.auth.models import PermissionsMixin
from django.conf import settings
from django.db import models
from django.utils import timezone

from .managers import UserManager


class Role(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_rol')
    name = models.CharField(
        max_length=100,
        unique=True,
        db_column='nombre_rol',
    )

    class Meta:
        db_table = 'roles'
        ordering = ('name',)

    def __str__(self):
        return self.name


class User(AbstractBaseUser, PermissionsMixin):
    id = models.AutoField(primary_key=True, db_column='id_usuarios')
    role = models.ForeignKey(
        Role,
        on_delete=models.RESTRICT,
        db_column='id_rol',
        related_name='users',
    )
    ci = models.CharField(max_length=50, unique=True)
    full_name = models.CharField(max_length=250, db_column='nombre_completo')
    is_active = models.BooleanField(
        default=True,
        db_default=True,
        db_column='estado_usuario',
    )
    is_staff = models.BooleanField(
        default=False,
        db_default=False,
        db_column='es_personal',
    )
    is_superuser = models.BooleanField(
        default=False,
        db_default=False,
        db_column='es_superusuario',
    )
    date_joined = models.DateTimeField(
        default=timezone.now,
        db_column='fecha_registro',
    )
    last_login = models.DateTimeField(
        blank=True,
        null=True,
        db_column='ultimo_acceso',
    )

    objects = UserManager()

    USERNAME_FIELD = 'ci'
    REQUIRED_FIELDS = ('full_name', 'role')

    class Meta:
        db_table = 'usuarios'
        ordering = ('full_name', 'ci')

    def __str__(self):
        return f'{self.full_name} ({self.ci})'


class StudentCode(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_codigo')
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        db_column='id_usuario',
        related_name='student_codes',
    )
    curriculum = models.ForeignKey(
        'catalog.Curriculum',
        on_delete=models.RESTRICT,
        db_column='id_malla',
        related_name='student_codes',
    )
    code = models.CharField(max_length=30, unique=True, db_column='codigo')
    is_active = models.BooleanField(
        default=True,
        db_default=True,
        db_column='estado',
    )

    class Meta:
        db_table = 'codigos'
        ordering = ('code',)

    def __str__(self):
        return self.code
