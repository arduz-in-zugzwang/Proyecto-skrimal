from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [('forum', '0001_initial')]

    operations = [
        migrations.RunSQL(
            sql="""
                ALTER TABLE comentario_foro
                ADD CONSTRAINT comentario_padre_misma_publicacion_fk
                FOREIGN KEY (id_coment_padre, id_publicacion)
                REFERENCES comentario_foro (id_comentario, id_publicacion)
                ON DELETE RESTRICT
            """,
            reverse_sql="""
                ALTER TABLE comentario_foro
                DROP CONSTRAINT comentario_padre_misma_publicacion_fk
            """,
        ),
    ]
