# Explicación de la base de datos de SKRIMAL

## Decisión de nombres

El SQL diseñado por el equipo será la fuente principal para construir la base de datos.

- Los modelos y atributos del código Django se escribirán en inglés.
- Las tablas y columnas de PostgreSQL conservarán los nombres en español definidos en el SQL.
- Django relacionará ambos nombres mediante `db_table` y `db_column`.

Ejemplo:

```python
class Career(models.Model):
    id = models.AutoField(
        primary_key=True,
        db_column="id_carrera",
    )
    name = models.CharField(
        max_length=250,
        unique=True,
        db_column="nombre_carrera",
    )
    is_active = models.BooleanField(
        default=True,
        db_column="estado",
    )

    class Meta:
        db_table = "carreras"
```

En Python se utilizará `career.name`, mientras que PostgreSQL almacenará el valor en `carreras.nombre_carrera`.

## Por qué existen varios archivos `models.py`

En un proyecto pequeño todos los modelos pueden estar dentro de una sola aplicación. SKRIMAL está dividido en aplicaciones según sus responsabilidades:

```text
accounts
catalog
academics
evaluations
notifications
forum
audit
```

Cada aplicación tendrá su propio `models.py` y su historial de migraciones. Esta separación solo organiza el código: todas las tablas se crearán en la misma base de datos `skrimal_db`, dentro del esquema `public` de PostgreSQL.

Los modelos de aplicaciones distintas pueden relacionarse. Por ejemplo:

```python
curriculum = models.ForeignKey(
    "catalog.Curriculum",
    on_delete=models.RESTRICT,
    db_column="id_malla",
)
```

Django utilizará estas relaciones para ordenar las migraciones y crear las claves foráneas correspondientes.

## Distribución de modelos

### `accounts`

| Modelo Django | Tabla PostgreSQL |
|---|---|
| `Role` | `roles` |
| `User` | `usuarios` |
| `StudentCode` | `codigos` |

El modelo `User` será personalizado y reemplazará a `auth.User` mediante:

```python
AUTH_USER_MODEL = "accounts.User"
```

Las contraseñas serán procesadas con el sistema seguro de Django y no se almacenarán como texto visible.

### `catalog`

| Modelo Django | Tabla PostgreSQL |
|---|---|
| `AcademicArea` | `area_academica` |
| `Career` | `carreras` |
| `Curriculum` | `malla_curricular` |
| `CurriculumSemester` | `semestre_curricular` |
| `Course` | `materias` |
| `CurriculumCourse` | `materia_malla` |
| `Prerequisite` | `prerrequisitos` |

### `academics`

| Modelo Django | Tabla PostgreSQL |
|---|---|
| `AcademicPeriod` | `periodo_academico` |
| `CourseEnrollment` | `inscripcion_materia` |
| `Grade` | `calificaciones` |

### `evaluations`

| Modelo Django | Tabla PostgreSQL |
|---|---|
| `AcademicEvent` | `evento_academico` |

### `forum`

| Modelo Django | Tabla PostgreSQL |
|---|---|
| `ForumPost` | `publicacion_foro` |
| `PostVersion` | `version_publicacion` |
| `ForumComment` | `comentario_foro` |
| `CommentVersion` | `version_comentario` |

### `notifications`

| Modelo Django | Tabla PostgreSQL |
|---|---|
| `Notification` | `notificaciones` |
| `NotificationStudentCode` | `notificacion_codigo` |

### `audit`

| Modelo Django | Tabla PostgreSQL |
|---|---|
| `Audit` | `auditoria` |
| `AuditDetail` | `detalle_auditoria` |

La auditoría se mantendrá en una aplicación independiente porque registra acciones realizadas sobre entidades de distintas áreas.

## Qué son las migraciones

Los modelos describen la estructura deseada de la base de datos. Las migraciones guardan el historial de cambios de esa estructura.

```text
SQL diseñado por el equipo
          ↓
Modelos Django separados por aplicación
          ↓
makemigrations
          ↓
Archivos de migración
          ↓
Revisión con sqlmigrate
          ↓
migrate
          ↓
Tablas y restricciones en PostgreSQL
```

`makemigrations` genera archivos que describen los cambios, pero no crea las tablas. `migrate` aplica esos archivos en PostgreSQL.

No se ejecutará manualmente el SQL original antes de las migraciones, porque Django intentaría crear las mismas tablas y PostgreSQL respondería que ya existen.

## Orden de implementación

1. Crear `Role`, `User`, su administrador personalizado y `AUTH_USER_MODEL`.
2. Crear los modelos del catálogo.
3. Crear `StudentCode`, que depende de `User` y `Curriculum`.
4. Crear los modelos académicos.
5. Crear las evaluaciones y el foro.
6. Crear las notificaciones, que dependen de varias aplicaciones.
7. Crear la auditoría.
8. Generar las migraciones por aplicación.
9. Revisar el SQL generado mediante `sqlmigrate`.
10. Aplicar las migraciones únicamente después de verificar nombres, relaciones y restricciones.

## Restricciones que deben conservarse

La traducción del SQL a modelos debe mantener:

- Claves primarias y foráneas.
- Restricciones únicas.
- Restricciones `CHECK`.
- Valores predeterminados.
- Estados permitidos.
- Rangos de notas, faltas, parciales e intentos.
- Relaciones autorreferenciales.
- Comportamientos `ON DELETE RESTRICT`.
- Fechas con zona horaria.

Las reglas que no puedan expresarse directamente con un campo Django se implementarán con `UniqueConstraint`, `CheckConstraint`, validación del modelo o una migración específica. Ninguna regla del diseño debe omitirse silenciosamente.

## Configuración local

Django se conecta a PostgreSQL mediante variables guardadas en el archivo privado `.env`. La plantilla pública `.env.example` indica qué variables necesita cada integrante.

Los archivos `.env` y `docs/explicacionBD.md` están ignorados por Git. El primero contiene secretos locales y el segundo es una explicación privada de trabajo que no debe publicarse en el repositorio.
