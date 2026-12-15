import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('accounts', '0002_studentcode'),
        ('forum', '0002_parent_comment_same_post'),
    ]

    operations = [
        migrations.AddField(
            model_name='forumpost',
            name='origin_student_code',
            field=models.ForeignKey(
                blank=True,
                db_column='id_codigo_origen',
                null=True,
                on_delete=django.db.models.deletion.RESTRICT,
                related_name='origin_forum_posts',
                to='accounts.studentcode',
            ),
        ),
    ]
