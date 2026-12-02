# Proyecto-skrimal

## 1. Crear la base de datos local (Windows y Linux)

Necesitás Git, Python 3.13 y PostgreSQL instalado y en ejecución. Para crear la base desde la terminal, el comando `psql` debe estar disponible. Si PowerShell no lo reconoce, podés usar **SQL Shell (psql)**, que viene con PostgreSQL.

### 2. Preparar Python e instalar las dependencias

**Windows (PowerShell)**

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

**Linux (Bash)**

```bash
python3.13 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
```

El primer comando crea el entorno virtual. Los comandos de esta guía usan su Python directamente, así que funcionan aunque abras otra terminal sin activar el entorno.

### 3. Crear la base vacía en PostgreSQL

**Si ya creaste `skrimal_db` vacía** en tu servidor local, pasá directamente al paso 4. Django creará sus tablas en el paso 5.

**Para crearla con pgAdmin (Windows o Linux)**, conectate a tu servidor, hacé clic derecho en **Databases → Create → Database…**, escribí `skrimal_db` y elegí como **Owner** el usuario que vas a configurar en `DB_USER`. Presioná **Save** y seguí con el paso 4.

**Para crearla desde la terminal (Windows o Linux)**, usá un usuario con permiso para crear bases. Para la configuración local habitual, conectate con el usuario `postgres` al puerto `5432`. Cuando lo pida, escribí la contraseña que elegiste para ese usuario durante la instalación:

```sh
psql -h localhost -p 5432 -U postgres -d postgres -c "CREATE DATABASE skrimal_db;"
```

Si abriste **SQL Shell (psql)**, conectate a la base `postgres` y ejecutá solo `CREATE DATABASE skrimal_db;` en su consola. Si ya tenés una base `skrimal_db` destinada al proyecto, continuá con el paso 4. Si tu instalación usa otro puerto o usuario, usá esos valores también en el paso siguiente.

### 4. Configurar las credenciales locales

Desde PowerShell:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(64))"
notepad .env
```

En Linux (Bash), usá estos comandos y abrí `.env` con tu editor preferido si usás otro distinto de `nano`:

```bash
[ -e .env ] || cp .env.example .env
.venv/bin/python -c "import secrets; print(secrets.token_urlsafe(64))"
nano .env
```

La primera línea crea tu archivo local si hace falta. En `DJANGO_SECRET_KEY=` pegá la clave aleatoria que imprimió el segundo comando (si ya tenés una clave configurada, conservala). En `DB_PASSWORD=` escribí la contraseña de tu **usuario de PostgreSQL**. Verificá también `DB_NAME=skrimal_db`, `DB_USER=postgres`, `DB_HOST=localhost` y `DB_PORT=5432`. Guardá y cerrá el archivo. El equipo comparte la plantilla `.env.example`; cada persona conserva sus claves en `.env`, que Git ignora.

### 5. Comprobar el destino y crear las tablas

**Windows (PowerShell)**

```powershell
.\.venv\Scripts\python.exe backend\manage.py check
.\.venv\Scripts\python.exe backend\manage.py shell -c "from django.db import connection; c=connection.cursor(); c.execute('SELECT current_database(), current_schema()'); print(c.fetchone())"
```

**Linux (Bash)**

```bash
.venv/bin/python backend/manage.py check
.venv/bin/python backend/manage.py shell -c "from django.db import connection; c=connection.cursor(); c.execute('SELECT current_database(), current_schema()'); print(c.fetchone())"
```

Cuando el primer comando termine sin errores y el segundo muestre `('skrimal_db', 'public')`, aplicá las migraciones:

**Windows (PowerShell)**

```powershell
.\.venv\Scripts\python.exe backend\manage.py migrate
.\.venv\Scripts\python.exe backend\manage.py showmigrations
```

**Linux (Bash)**

```bash
.venv/bin/python backend/manage.py migrate
.venv/bin/python backend/manage.py showmigrations
```

`migrate` crea las tablas en el orden de sus dependencias. `showmigrations` muestra `[X]` junto a cada migración aplicada. En pgAdmin, abrí **skrimal_db → Schemas → public → Tables**, hacé clic derecho en **Tables** y elegí **Refresh**. Deberías ver tablas del proyecto como `usuarios`, `materias` y `calificaciones`, además de las tablas internas de Django.

## Volver al proyecto después de cerrar todo

Los pasos 1 a 5 son la preparación inicial de cada computadora. Al volver, PostgreSQL conserva las tablas, los datos y el registro de migraciones aplicadas. La carpeta `.venv` y el archivo `.env` también siguen en el proyecto.

Abrí el proyecto y una terminal en la raíz (junto a este README). Con el servicio de PostgreSQL en ejecución, arrancá el backend:

**Windows (PowerShell)**

```powershell
.\.venv\Scripts\python.exe backend\manage.py runserver
```

**Linux (Bash)**

```bash
.venv/bin/python backend/manage.py runserver
```

Django lee tu `.env` y usa esa conexión cuando consulta la base. Podés abrir [Django Admin](http://127.0.0.1:8000/admin/) para ver la pantalla de acceso. Dejá la terminal abierta mientras probás el backend. Al terminar, detenelo con **Ctrl+C**. Podés mantener pgAdmin cerrado durante todo el proceso.

- **Para trabajar en servicios**, editá el `services.py` de la aplicación correspondiente. Para probar código con el ORM y la misma conexión, abrí otra terminal en la raíz y ejecutá `.\.venv\Scripts\python.exe backend\manage.py shell` en Windows o `.venv/bin/python backend/manage.py shell` en Linux. Por ejemplo, `from apps.catalog.models import Career; print(Career.objects.count())` consulta cuántas carreras hay en tu base. También podés usar esta consola por sí sola.
- **Para trabajar en el frontend**, mantené Django ejecutándose cuando pruebes llamadas a la API. El navegador enviará peticiones HTTP al backend y Django consultará PostgreSQL con las credenciales locales. En esta versión la ruta registrada es `/admin/`; los endpoints de la aplicación y el comando de arranque del frontend quedan para su implementación.
- **¿Cuándo volver a migrar?** Editar servicios o pantallas y reiniciar el servidor usa las tablas existentes. Ejecutá `migrate` cuando haya migraciones nuevas, por ejemplo después de actualizar tu rama.

### Cuando el equipo publique cambios

Actualizá tu rama, instalá las dependencias y aplicá las migraciones pendientes:

**Windows (PowerShell)**

```powershell
git pull --ff-only
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\.venv\Scripts\python.exe backend\manage.py migrate
```

**Linux (Bash)**

```bash
git pull --ff-only
.venv/bin/python -m pip install -r backend/requirements.txt
.venv/bin/python backend/manage.py migrate
```

Para reproducir la base alcanzan las migraciones incluidas en Git. El comando `makemigrations` se usa al desarrollar un cambio en los modelos.
