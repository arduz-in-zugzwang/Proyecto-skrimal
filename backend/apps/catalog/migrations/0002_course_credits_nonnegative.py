
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("catalog", "0001_initial"),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name="course",
            name="materia_creditos_positivos",
        ),
        migrations.AddConstraint(
            model_name="course",
            constraint=models.CheckConstraint(
                condition=models.Q(("credits__gte", 0)),
                name="materia_creditos_no_negativos",
            ),
        ),
    ]
