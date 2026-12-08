from django.core.exceptions import FieldDoesNotExist

from .models import Audit, AuditDetail

ADMIN_SOURCE = 'django_admin'
HIDDEN_FIELDS = {'password'}


def as_text(value):
    return None if value is None else str(value)


def record_action(actor, instance, action, *, reason=None, changes=None, source=ADMIN_SOURCE):
    """Registra una acción administrativa: responsable, fecha (automática), cambios y motivo.

    changes: {nombre_de_columna: (valor_anterior, valor_nuevo)}. Se omiten los campos sin cambio
    y los campos sensibles, como la contraseña.
    """
    audit = Audit.objects.create(actor=actor, entity=instance._meta.db_table, record_id=instance.pk,
                                 action=action, reason=reason or None, source=source)
    for field, (old, new) in (changes or {}).items():
        old, new = as_text(old), as_text(new)
        if field not in HIDDEN_FIELDS and old != new:
            AuditDetail.objects.create(audit=audit, field_name=field, old_value=old, new_value=new)
    return audit


def form_changes(form, before, after):
    """Cambios de un formulario de Django Admin, con el nombre de columna de la base de datos."""
    changes = {}
    for name in form.changed_data:
        try:
            field = after._meta.get_field(name)
        except FieldDoesNotExist:  # p. ej. password1/password2 del formulario de alta
            continue
        if field.concrete and not field.many_to_many and field.name not in HIDDEN_FIELDS:
            changes[field.column] = (field.value_to_string(before) if before else None,
                                     field.value_to_string(after))
    return changes
