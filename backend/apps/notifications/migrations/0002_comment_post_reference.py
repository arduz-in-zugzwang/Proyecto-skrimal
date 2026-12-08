from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [('notifications', '0001_initial')]

    operations = [
        migrations.RunSQL(
            sql="""
                ALTER TABLE notificaciones
                ADD CONSTRAINT notificacion_comentario_publicacion_fk
                FOREIGN KEY (id_comentario, id_publicacion)
                REFERENCES comentario_foro (id_comentario, id_publicacion)
                ON DELETE RESTRICT
            """,
            reverse_sql="""
                ALTER TABLE notificaciones
                DROP CONSTRAINT notificacion_comentario_publicacion_fk
            """,
        ),
    ]
