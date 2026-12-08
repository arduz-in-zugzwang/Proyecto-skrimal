# SKRIMAL

Plataforma web de seguimiento y planificación académica para estudiantes de la Universidad Privada Boliviana (UPB). El proyecto permite gestionar el acceso a distintas trayectorias académicas desde una misma cuenta. La conexión institucional del prototipo se simula mediante datos ficticios; no requiere credenciales de UPBNET.

## 1. Tecnologías y estructura

- Backend: Python 3.13, Django, Django REST Framework y Simple JWT.
- Base de datos: PostgreSQL (entorno local probado con PostgreSQL 16).
- Frontend: React, TypeScript, Vite, Tailwind CSS, React Router y TanStack Query.
- Pruebas: Django/DRF y Playwright.

```text
Proyecto-skrimal/
├── backend/          # API, modelos, servicios y migraciones
├── frontend/         # Aplicación web
├── extension/        # Extensión de captura académica
├── mock/             # Simulación de servicios académicos
├── .env.example      # Plantilla de configuración
└── README.md         # Guía compartida de desarrollo
```

## 2. Preparación inicial

Instalar Git, Python 3.13, PostgreSQL, Node.js y npm. El entorno frontend se verificó con Node.js 24.22.0 y npm 11.19.1. pgAdmin 4 es opcional y permite administrar PostgreSQL gráficamente. En Windows puede utilizarse SQL Shell (psql) si `psql` no está en el PATH.

Clonar el repositorio si todavía no se dispone de él:

```bash
git clone https://github.com/arduz-in-zugzwang/Proyecto-skrimal.git
cd Proyecto-skrimal
```

Todos los comandos de backend de esta guía se ejecutan desde la raíz del repositorio. No es necesario activar el entorno virtual si se utiliza directamente su ejecutable de Python.

### 2.1. Crear el entorno virtual e instalar dependencias del backend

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

Si `.venv` ya existe y funciona, omitir su creación y actualizar únicamente las dependencias. Simple JWT se instala desde `backend/requirements.txt`.

### 2.2. Crear la base de datos local

PostgreSQL debe estar instalado y en ejecución. Si ya existe `skrimal_db` para el proyecto, no volver a crearla ni eliminar sus datos.

**Mediante pgAdmin 4 (Windows o Linux):** registrar el servidor local, conectarse y seleccionar **Databases → Create → Database**. Introducir `skrimal_db` y elegir como propietario el usuario que se configurará en `DB_USER`.

**Mediante terminal (Windows o Linux):**

```bash
psql -h localhost -p 5432 -U postgres -d postgres -c "CREATE DATABASE skrimal_db;"
```

Si se utiliza SQL Shell, conectarse a la base `postgres` y ejecutar `CREATE DATABASE skrimal_db;`. Ajustar usuario, host y puerto si la instalación local utiliza otros valores.

### 2.3. Configurar las variables de entorno

Crear `.env` en la raíz a partir de `.env.example` sin sobrescribir un archivo existente.

**Windows (PowerShell)**

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(64))"
notepad .env
```

**Linux (Bash)**

```bash
[ -e .env ] || cp .env.example .env
.venv/bin/python -c "import secrets; print(secrets.token_urlsafe(64))"
nano .env
```

Completar `DJANGO_SECRET_KEY` con una clave aleatoria (conservar la existente si ya está configurada) y `DB_PASSWORD` con la contraseña del usuario local de PostgreSQL. Revisar los demás valores:

```dotenv
DJANGO_DEBUG=True
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1
DB_NAME=skrimal_db
DB_USER=postgres
DB_HOST=localhost
DB_PORT=5432
CSRF_TRUSTED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

Los orígenes CSRF y CORS corresponden al frontend local. Si ya se dispone de `.env`, agregar o actualizar estas variables sin duplicarlas. Si Vite utiliza otro puerto, ajustar los orígenes y reiniciar Django. No desactivar CSRF para resolver errores de origen.

El archivo `.env` es privado y no debe subirse a Git. `.env.example` solo contiene valores de ejemplo, nunca secretos reales. En producción la configuración requiere una clave `JWT_SIGNING_KEY` independiente y orígenes/hosts autorizados propios del despliegue; no reutilizar la configuración de desarrollo.

### 2.4. Verificar la conexión y aplicar migraciones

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

Si el primer comando no reporta errores y el segundo muestra `('skrimal_db', 'public')` (o la base local esperada), aplicar las migraciones existentes:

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

`[X]` indica una migración aplicada. Además de las tablas del proyecto, se crean las tablas internas de Django y `token_blacklist` de Simple JWT. No es necesario generar migraciones nuevas para instalar el proyecto.

### 2.5. Cargar datos ficticios de prueba

Una vez aplicadas las migraciones, ejecutar el comando de precarga en la base local de desarrollo:

**Windows (PowerShell)**

```powershell
.\.venv\Scripts\python.exe backend\manage.py seed_pb_accounts
```

**Linux (Bash)**

```bash
.venv/bin/python backend/manage.py seed_pb_accounts
```

El comando utiliza los modelos existentes de cuentas y catálogo. Es idempotente y conserva las contraseñas de las cuentas ya registradas. No reinicia los usuarios ni sustituye un catálogo curricular completo.

| CI ficticio | Complemento | Caso de prueba |
|---|---|---|
| `00007001` | — | Una carrera |
| `00007001` | `1A` | Dos carreras |
| `00007003` | — | Tres carreras |
| `00007004` | — | Cuenta previamente registrada |
| `00007005` | — | Cuenta deshabilitada |
| `00007006` | `2B` | Un código inactivo |

Para probar el registro, elegir un estudiante que todavía no se haya registrado y establecer una contraseña de prueba. El CI y los códigos deben conservar sus ceros iniciales.

### 2.6. Instalar dependencias del frontend

Desde la raíz, en Windows o Linux:

```bash
cd frontend
npm ci
```

`npm ci` utiliza el `package-lock.json` compartido para reproducir las dependencias. Si se está incorporando una dependencia nueva de manera acordada, utilizar `npm install` y revisar los cambios del manifiesto y del lockfile.

## 3. Ejecutar SKRIMAL

Después de la preparación inicial, no hace falta repetir la creación de la base, del entorno virtual o la precarga cada vez que se abre el proyecto.

### Terminal 1: backend

Comprobar que PostgreSQL esté en ejecución. Desde la raíz:

**Windows (PowerShell)**

```powershell
.\.venv\Scripts\python.exe backend\manage.py runserver
```

**Linux (Bash)**

```bash
.venv/bin/python backend/manage.py runserver
```

### Terminal 2: frontend

Desde la raíz, en Windows o Linux:

```bash
cd frontend
npm run dev
```

Mantener ambas terminales abiertas durante el desarrollo. El proxy de Vite redirige `/api` al backend en el puerto 8000.

| Servicio | Dirección local |
|---|---|
| Aplicación web | http://localhost:5173 |
| Registro | http://localhost:5173/registro |
| Inicio de sesión | http://localhost:5173/acceso |
| Inicio protegido | http://localhost:5173/inicio |
| Django Admin | http://127.0.0.1:8000/admin/ |

La raíz de Django puede devolver 404 porque el backend ofrece rutas de API y administración. Para detener cada servidor, pulsar `Ctrl+C` en su terminal.

## 4. Funcionalidades y contratos compartidos

### PB-01 — Crear una cuenta

Registro mediante CI y complemento opcional, consulta de códigos académicos, selección de trayectoria inicial, definición y confirmación de contraseña, aceptación de términos y confirmación del registro.

### PB-02 — Acceder a mi cuenta y cambiar de carrera

Login mediante código académico y contraseña, perfil, cambio de carrera sin cerrar sesión, restauración del contexto al recargar y cierre de sesión. La pantalla Inicio actual es una base mínima para integrar las historias posteriores, no la implementación completa del módulo Inicio.

### Reglas de cuentas y contexto académico

- Una persona tiene una cuenta y puede tener varios códigos académicos. Todos comparten la misma contraseña; no existe carrera principal.
- El CI con complemento se normaliza como `CI-COMPLEMENTO` en el campo existente. Los datos precargados sin registrar tienen una contraseña no utilizable; el registro establece el hash mediante Django.
- La autenticación usa JWT con `Authorization: Bearer <access_token>`. El access token dura 15 minutos y se mantiene en memoria en el cliente web; el refresh token se conserva en cookie HttpOnly con límite de siete días.
- El contexto académico depende del acceso actual, no de una preferencia global del usuario. El backend valida la pertenencia y el estado del código en cada operación protegida.
- Para nuevas historias, reutilizar `request.user` y `request.active_student_code` con la autenticación y permisos correspondientes. No confiar en un `user_id` enviado por el cliente para determinar el propietario de datos.
- En React, reutilizar `src/api/`, `src/stores/authStore.ts`, `src/stores/academicContextStore.ts`, los layouts y rutas protegidas. Las consultas y cachés académicas deben distinguir cuenta y código activo; las simulaciones locales también deben permanecer separadas por contexto.

### Rutas de cuentas disponibles

Prefijo común: `/api/v1/`.

| Método | Ruta relativa | Responsabilidad |
|---|---|---|
| GET | `auth/csrf/` | Obtener token CSRF para operaciones web protegidas |
| POST | `auth/register/lookup/` | Consultar CI y códigos elegibles |
| POST | `auth/register/` | Completar registro |
| POST | `auth/login/` | Iniciar sesión |
| POST | `auth/refresh/` | Renovar acceso |
| GET | `auth/me/` | Consultar identidad y contexto |
| GET | `student-codes/` | Consultar códigos asociados |
| POST | `auth/active-code/` | Cambiar trayectoria activa |
| POST | `auth/logout/` | Cerrar el acceso actual |

Consultar los serializers, vistas y servicios de `backend/apps/accounts/` para los contratos completos.

### PB-14 — Catálogo de solo lectura en Django Admin

Todo el catálogo (áreas, carreras, mallas, semestres, materias y prerrequisitos) es solo de consulta en Django Admin. No se puede añadir, editar ni eliminar, y el servidor responde 403 aunque se fuerce la petición. El catálogo se carga únicamente con comandos de precarga o fixtures. Al abrir una malla se muestra la tabla por semestre con código, materia, créditos, prerrequisitos y materias sucesoras.

### PB-15 — Gestión de cuentas y anuncios

- **Cuentas:** en Users, las acciones *Desactivar* y *Reactivar las cuentas seleccionadas* piden un motivo obligatorio. Al desactivar se cierran todas las sesiones de esa persona. Un administrador no puede desactivar su propia cuenta.
- **Anuncios:** la sección *Anuncios* permite crear, publicar u ocultar y eliminar anuncios generales o de una materia. El remitente es el administrador que lo crea. Los estudiantes solo ven los anuncios publicados: los generales y los de materias que cursan en el período vigente.
- **Auditoría:** cada acción queda registrada en Audits con actor, fecha, motivo, origen y los campos cambiados.
- Se considera administrador a un usuario con `is_staff`.
- La pantalla de anuncios en React queda pendiente; ya existe la ruta de la API.

### Extensión del navegador

El login web rechaza a la extensión por seguridad (cookie y verificación de origen), por eso la extensión usa rutas propias. Devuelven `access` y `refresh` en el cuerpo de la respuesta, sin cookies, y la extensión envía `Authorization: Bearer <access_token>`.

La importación verifica que las notas sean de la misma persona (por nombre) y de la carrera del código activo (al menos 60 % de coincidencia con la malla). Guarda períodos, inscripciones con número de intento, notas y faltas sin duplicar, y registra la sincronización en Audits con origen `extension`. Decisiones: nota de aprobación 60; se importan también verano e invierno; N3P y F3P no se guardan porque no existe campo en `notas`.

### Rutas de anuncios y extensión

| Método | Ruta relativa | Responsabilidad |
|---|---|---|
| GET | `announcements/` | Anuncios visibles para el estudiante |
| POST | `auth/extension/login/` | Iniciar sesión desde la extensión |
| POST | `auth/extension/refresh/` | Renovar el acceso de la extensión |
| POST | `auth/extension/logout/` | Cerrar la sesión de la extensión |
| POST | `academic-records/import/verify/` | Verificar persona y carrera antes de importar |
| POST | `academic-records/import/` | Guardar las notas importadas |

### Probar PB-14 y PB-15 en Django Admin

Después de `seed_pb_accounts`, cargar una malla de prueba y crear un administrador local (contraseña solo de prueba):

```powershell
.\.venv\Scripts\python.exe backend\manage.py shell -c "from apps.catalog.models import *; a,_=AcademicArea.objects.get_or_create(name='Area demo'); m=Curriculum.objects.get(career__name__endswith='Sistemas'); data=[(1,'DEMO101','Programacion I',4,[]),(1,'DEMO102','Calculo I',4,[]),(2,'DEMO201','Programacion II',4,['DEMO101']),(2,'DEMO202','Calculo II',4,['DEMO102']),(3,'DEMO301','Estructuras de datos',5,['DEMO201','DEMO202'])]; mc={c:CurriculumCourse.objects.get_or_create(course=Course.objects.get_or_create(code=c,defaults={'name':n,'credits':cr,'academic_area':a})[0],semester=CurriculumSemester.objects.get_or_create(curriculum=m,number=s)[0])[0] for s,c,n,cr,p in data}; [Prerequisite.objects.get_or_create(curriculum_course=mc[c],predecessor=mc[q]) for s,c,n,cr,p in data for q in p]; print('Catalogo demo listo')"
.\.venv\Scripts\python.exe backend\manage.py shell -c "from apps.accounts.models import Role, User; r,_=Role.objects.get_or_create(name='Administrador'); User.objects.create_superuser(ci='9000001', full_name='Administrador', role=r, password='Cambia-esta-clave-1')"
```

Entrar a `http://127.0.0.1:8000/admin/` con CI `9000001`.
## 5. Pruebas y verificaciones

### Backend (desde la raíz)

**Windows (PowerShell)**

```powershell
.\.venv\Scripts\python.exe backend\manage.py .\.venv\Scripts\python.exe backend\manage.py test apps -v 2
.\.venv\Scripts\python.exe backend\manage.py check
.\.venv\Scripts\python.exe backend\manage.py makemigrations --check --dry-run
```

**Linux (Bash)**

```bash
.venv/bin/python backend/manage.py test .venv/bin/python backend/manage.py test apps -v 2
.venv/bin/python backend/manage.py check
.venv/bin/python backend/manage.py makemigrations --check --dry-run
```

Django crea y elimina una base de pruebas aislada (por ejemplo, `test_skrimal_db`). El usuario de PostgreSQL necesita permiso para crear esa base. No ejecutar `flush` ni eliminar la base de desarrollo para solucionar problemas de pruebas.

### Frontend (desde `frontend/`)

```bash
npm run build
npx playwright install chromium
npm run test:e2e
```

La instalación de Chromium se realiza inicialmente o cuando Playwright requiere otra versión del navegador. Detener `npm run dev` antes de ejecutar Playwright para liberar el puerto 5173; las pruebas levantan su propio servidor.

### Estado de verificación — 7 de diciembre de 2026

| Comprobación | Resultado local |
|---|---|
| Backend sobre PostgreSQL | 26 pruebas aprobadas (16 + 10 de PB-14, PB-15 y extensión), ninguna omitida  |
| Playwright | 3 pruebas aprobadas |
| TypeScript y build de Vite | Correctos |
| Consistencia de migraciones | Sin cambios pendientes en modelos |
| Registro, login y cambio de carrera manuales | Satisfactorios |

Las pruebas Playwright utilizan respuestas simuladas de la API. No equivalen a una suite automatizada de integración con PostgreSQL. Sigue pendiente automatizar ese recorrido completo, revisar la fidelidad visual al mockup y cerrar la auditoría arquitectónica.

## 6. Consultar la base de datos y trabajar en servicios

En pgAdmin 4, desplegar **Servers → servidor local → Databases → skrimal_db → Schemas → public → Tables**. Sobre una tabla, seleccionar **View/Edit Data → All Rows**. Las tablas `usuarios`, `codigos`, `carreras` y `malla_curricular` permiten inspeccionar las relaciones de las cuentas. Usar consultas de lectura para evitar alterar accidentalmente los datos de prueba.

También puede utilizarse el ORM de Django mediante `manage.py shell`, con el mismo ejecutable de Python utilizado en los pasos anteriores. Por ejemplo:

```python
from apps.catalog.models import Career
print(Career.objects.count())
```

Mantener la separación de modelos, serializers, servicios, vistas y rutas del backend. En frontend, integrar nuevas funcionalidades dentro de sus módulos correspondientes y reutilizar la infraestructura compartida.

## 7. Actualizar el proyecto y colaborar

Antes de actualizar, comprobar la rama activa y su remoto con `git branch -vv`, conservar el trabajo local y seguir la estrategia de integración acordada por el equipo. No ejecutar `git pull` de manera automática si el upstream apunta a una rama distinta de la que se desea actualizar.

Una vez obtenidos los cambios correctos, actualizar dependencias y aplicar migraciones pendientes:

**Windows (PowerShell, desde la raíz)**

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\.venv\Scripts\python.exe backend\manage.py migrate
cd frontend
npm ci
```

**Linux (Bash, desde la raíz)**

```bash
.venv/bin/python -m pip install -r backend/requirements.txt
.venv/bin/python backend/manage.py migrate
cd frontend
npm ci
```

Utilizar `makemigrations` únicamente cuando se desarrollen cambios acordados en los modelos. Mantener fuera de Git `.env`, entornos virtuales, dependencias instaladas, builds, resultados de pruebas y documentación privada local. Compartir `requirements.txt`, `package.json`, `package-lock.json`, migraciones y `.env.example` cuando corresponda.

Este README es acumulativo: actualizar las instrucciones generales cuando cambie el proyecto y documentar los detalles de cada contribución, pruebas y decisiones específicas en su Pull Request. Cualquier cambio de arquitectura o contrato compartido debe coordinarse con el equipo.

## 8. Consideraciones pendientes

- Coordinar la migración de la extensión a JWT.
- Aprobar el texto definitivo de términos y condiciones y decidir si debe registrarse su fecha y versión de aceptación.
- Completar la revisión visual, arquitectónica y las pruebas integradas del navegador contra el backend real.
- El registro por CI utiliza datos ficticios y no verifica por sí solo la identidad institucional. Antes de un uso real debe incorporarse un mecanismo seguro de verificación de identidad.
