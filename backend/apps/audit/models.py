from django.conf import settings
from django.db import models
from django.contrib.postgres.functions import TransactionNow


class AuditAction(models.TextChoices):
    CREATED = 'creado', 'Creado'
    MODIFIED = 'modificado', 'Modificado'
    DELETED = 'eliminado', 'Eliminado'
    DEACTIVATED = 'desactivado', 'Desactivado'
    REACTIVATED = 'reactivado', 'Reactivado'
    SYNCED = 'sincronizado', 'Sincronizado'


class Audit(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_auditoria')
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.RESTRICT,
        db_column='id_usuario_accion', related_name='audit_actions',
    )
    entity = models.CharField(max_length=100, db_column='entidad')
    record_id = models.IntegerField(db_column='id_registro')
    action = models.CharField(max_length=50, choices=AuditAction.choices, db_column='accion')
    reason = models.TextField(null=True, blank=True, db_column='motivo')
    action_at = models.DateTimeField(db_default=TransactionNow(), editable=False, db_column='fecha_accion')
    source = models.CharField(max_length=50, db_column='origen')

    class Meta:
        db_table = 'auditoria'
        ordering = ('-action_at', '-id')
        constraints = [
            models.CheckConstraint(condition=models.Q(record_id__gt=0), name='auditoria_registro_positivo'),
            models.CheckConstraint(condition=models.Q(action__in=AuditAction.values), name='auditoria_accion_valida'),
        ]

    def __str__(self):
        return f'{self.entity} #{self.record_id} ({self.action})'


class AuditDetail(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_detalle')
    audit = models.ForeignKey(Audit, on_delete=models.RESTRICT, db_column='id_auditoria', related_name='details')
    field_name = models.CharField(max_length=100, db_column='campo_modificado')
    old_value = models.TextField(null=True, blank=True, db_column='valor_anterior')
    new_value = models.TextField(null=True, blank=True, db_column='valor_nuevo')

    class Meta:
        db_table = 'detalle_auditoria'
        constraints = [
            models.UniqueConstraint(fields=('audit', 'field_name'), name='detalle_auditoria_campo_unico'),
            models.CheckConstraint(
                condition=(
                    models.Q(old_value__isnull=True, new_value__isnull=False)
                    | models.Q(old_value__isnull=False, new_value__isnull=True)
                    | (models.Q(old_value__isnull=False, new_value__isnull=False)
                       & ~models.Q(old_value=models.F('new_value')))
                ),
                name='detalle_auditoria_valores_distintos',
            ),
        ]

    def __str__(self):
        return self.field_name
