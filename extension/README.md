# SKRIMAL – Importador de notas (extensión v8)

Extensión de navegador que **lee las notas e inasistencias del estudiante en UPBnet** y las **envía a SKRIMAL**. Es la "sincronización de la información académica" de las historias de usuario HU 03, HU 16, HU 19 y HU 25.

- Usa la sesión de UPBnet que el estudiante ya tiene abierta, así que **nunca pide ni ve la contraseña de UPBnet**.
- Solo lee la página **Estudiante Pregrado → Notas**. En cualquier otra página no lee nada.
- **Nunca se conecta a la base de datos.** Envía las notas a la API de Django y Django las guarda en `skrimal_db`.

## Estructura

```
Proyecto-skrimal
├── extension/
│   ├── manifest.json      configuración (Chrome, Edge, Brave, Opera y Firefox)
│   ├── lector-upb.js      lee la tabla de notas dentro de UPBnet
│   ├── popup/             ventana de la extensión (HTML, CSS, JS)
│   ├── icons/
│   └── README.md          este archivo
└── mock/
    ├── servidor_mock.py   recibe las notas hasta que el backend de Django esté listo
    └── mallas.json        mallas de prueba de las dos carreras
```

## Cómo probarla

### 1. Encender el servidor de prueba

1. Abre `mock/servidor_mock.py` y cambia `NOMBRE_CUENTA` por tu nombre **tal como aparece en UPBnet**.
2. En PyCharm: clic derecho en `servidor_mock.py` → **Run**. También puedes usar la terminal: `python mock/servidor_mock.py`.
3. Déjalo encendido mientras usas la extensión.

### 2. Cargar la extensión

**En Firefox:**
1. Abre `about:debugging` → **Este Firefox**.
2. Presiona **Cargar complemento temporal…** y elige `extension/manifest.json`.
3. Firefox la quita al cerrarse. Cárgala otra vez cada vez que lo abras.

**En Chrome, Edge o Brave:**
1. Abre `chrome://extensions` (o `edge://extensions`, `brave://extensions`).
2. Activa **Modo de desarrollador**.
3. Presiona **Cargar descomprimida** y elige la carpeta `extension`.

### 3. Usarla

1. Entra a **UPBnet → Estudiante Pregrado → Notas**.
2. Presiona el ícono de **SKRIMAL**. La primera vez, inicia sesión con **90001** / **demo**.
3. La extensión **lee tus notas sola** y te dice en qué carrera se guardarán.
4. Presiona **Guardar en SKRIMAL**.
5. En la consola de PyCharm donde corre `servidor_mock.py` aparece cuántas notas llegaron.

Si abres la extensión en otra página, te muestra un botón **Ir a mis notas de UPBnet**. Cuando la página de Notas cargue, presiona otra vez el ícono de SKRIMAL.

**Si tu carrera sale "Bloqueada"**, algunas de tus materias no están en la malla de prueba. Agrega sus nombres en `mock/mallas.json` y reinicia el servidor.

## Contrato con la API de Django

Las rutas siguen la sección 8 de *SKRIMAL: estructura técnica del proyecto* (prefijo `/api/v1/`):

| Ruta | App de Django | Archivo donde se implementa |
| --- | --- | --- |
| `auth/extension/login/`, `refresh/`, `logout/` | `accounts` | `backend/apps/accounts/extension_views.py` |
| `academic-records/import/verify/`, `academic-records/import/` | `academics` | vista en `backend/apps/academics/import_views.py`, lógica en `backend/apps/academics/import_services.py` |

Las inasistencias (`f1p` a `fpf`) se guardan en `AbsenceRecord` de la app `evaluations`.

La extensión tiene su propio login, sin cookies: el login web usa cookie y CSRF, que el navegador no permite desde `chrome-extension://` ni `moz-extension://`. Todas las rutas, menos login, refresh y logout, llevan el header `Authorization: Bearer <access>`. Si el `access` vence (15 minutos), la extensión pide otro con el `refresh` (7 días) y repite la petición. Los errores responden `{"detail": "mensaje"}`, y la extensión muestra ese mensaje tal cual, así que debe estar escrito en español claro.

| Endpoint | Envía | Responde | Errores |
| --- | --- | --- | --- |
| `POST /api/v1/auth/extension/login/` | `codigo`, `password` | `access`, `refresh`, `usuario: {id, nombre}`, `contexto: {codigo, carrera, …}` | `401` código o contraseña incorrectos |
| `POST /api/v1/auth/extension/refresh/` | `refresh` | `access` | `401` sesión vencida o revocada |
| `POST /api/v1/auth/extension/logout/` | `refresh` | `204` sin contenido | — |
| `POST /api/v1/academic-records/import/verify/` | `estudiante_en_pagina`, `gestiones` | `mismo_estudiante`, `motivo`, `carreras: [{codigo, carrera, coinciden, total, permitida, motivo, fuera_de_malla}]`, `sugerida`, `ignoradas` | `401` |
| `POST /api/v1/academic-records/import/` | `codigo_estudiante`, `origen`, `capturado_en`, `estudiante_en_pagina`, `gestion_actual`, `gestiones` | `importadas`, `no_encontradas`, `ignoradas` | `401` · `403` código ajeno · `409` notas que no corresponden |

Formato de `gestiones`:

```json
[
  {
    "gestion": "SEGUNDO2026",
    "materias": [
      {
        "nombre": "MÉTODOS NUMÉRICOS",
        "n1p": 100, "n2p": 96, "n3p": null, "npf": 96, "nfinal": 97,
        "f1p": 0, "f2p": 1, "f3p": null, "fpf": 0
      }
    ]
  }
]
```

- `n1p` a `nfinal`: notas (0 a 100). Una nota vacía o con `*` en UPBnet llega como `null`.
- `f1p` a `fpf`: inasistencias por parcial y del final (HU 16). Una celda vacía llega como `null`.
- `gestion_actual`: la gestión más reciente del desplegable de UPBnet (por ejemplo `SEGUNDO2026`).

### Estado de cada materia (para la malla, HU 03)

| Caso | Estado |
| --- | --- |
| Tiene `nfinal` | Aprobada o reprobada, según la nota mínima |
| Es de `gestion_actual` y `nfinal` es `null` | **En curso** |
| Es de una gestión pasada y `nfinal` es `null` | Sin nota final (no es "en curso") |
| Su nombre empieza con `PREPA` | Preuniversitario: no cuenta y no se guarda |

### En qué carrera se guardan las notas

La extensión **no decide**: solo muestra lo que responde SKRIMAL.

1. SKRIMAL compara cada materia leída con la malla de cada carrera (cada código) del estudiante.
2. Las materias del **preuniversitario** (las que empiezan con `PREPA`, como «PREPA 2 - FÍSICA») no cuentan: se quitan antes de calcular y no se guardan. Vuelven en `ignoradas`.
3. Una carrera está **permitida** si al menos el 60 % de las materias (sin el preuniversitario) están en su malla y el nombre de UPBnet coincide con el de la cuenta.
4. `sugerida` es la carrera permitida con más coincidencias.
5. **Si hay empate** (por ejemplo, en primer semestre, cuando todas las materias son comunes), `sugerida` es `null` y la extensión le pide al estudiante que elija.
6. Todas las notas leídas se guardan en **un solo código**, porque cada sesión de UPBnet muestra las notas de un código. Las materias que no están en esa malla vuelven en `no_encontradas`.

### Lo que Django debe hacer al importar

- **Verificar otra vez** todo, aunque la extensión ya lo haya hecho. Django nunca confía en lo que manda la extensión.
- Comprobar que `codigo_estudiante` pertenece a la cuenta del token.
- Comprobar que el nombre de `estudiante_en_pagina` coincide con el de la cuenta. Si no coincide, son notas de otra persona y se rechazan.
- Permitir una carrera solo si al menos el **60 %** de las materias leídas están en su malla.
- Cruzar cada `nombre` con la malla usando el nombre normalizado: mayúsculas, sin tildes y con espacios simples.
- Guardar o reemplazar las notas reales de ese código, **sin tocar las simulaciones**.
- Devolver en `no_encontradas` las materias que no pudo cruzar.

`servidor_mock.py` ya hace todo esto, así que sirve como referencia para programarlo en Django.
