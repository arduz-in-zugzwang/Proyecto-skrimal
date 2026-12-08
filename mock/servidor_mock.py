"""
SKRIMAL · Servidor de prueba (mock)

Hace de "Django" mientras el backend real no está listo. Responde los mismos
endpoints que usará la extensión:

    POST /api/v1/auth/extension/login/            (en Django: app accounts)
    POST /api/v1/auth/extension/refresh/          (en Django: app accounts)
    POST /api/v1/auth/extension/logout/           (en Django: app accounts)
    POST /api/v1/academic-records/import/verify/  (en Django: app academics)
    POST /api/v1/academic-records/import/         (en Django: app academics)

Solo RECIBE las notas que manda la extensión (no es una página web).
La extensión lee tu UPBnet original.

Cómo usarlo:
    1. Cambia NOMBRE_CUENTA por tu nombre tal como aparece en UPBnet.
    2. Ejecuta:  python mock/servidor_mock.py
    3. En la extensión entra con el código 90001 y la contraseña demo.

No necesita instalar nada: usa solo la biblioteca estándar de Python.
Las notas se guardan en mock/notas_recibidas.json (no es la base de datos real).
"""

import json
import secrets
import socket
import sys
import unicodedata
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

# ----------------------------------------------------------------- configuración

NOMBRE_CUENTA = "Andrea Trujillo Antezana"   # ← tu nombre tal como aparece en UPBnet
PUERTO = 8000
MINIMO_COINCIDENCIA = 0.60                   # % de materias que deben estar en la malla

# Una sola persona con dos carreras (dos códigos). Solo se entra con el asignado.
CUENTA = {
    "codigo_asignado": "90001",
    "password": "demo",
    "codigos": [
        {"codigo": "90001", "carrera_id": "SIS"},
        {"codigo": "90002", "carrera_id": "IA"},
    ],
}

CARPETA = Path(__file__).resolve().parent
_DATOS_MALLAS = json.loads((CARPETA / "mallas.json").read_text(encoding="utf-8"))
MALLAS = _DATOS_MALLAS["carreras"]
ARCHIVO_NOTAS = CARPETA / "notas_recibidas.json"
TOKENS: set[str] = set()          # tokens de acceso vigentes
RENOVACION: set[str] = set()      # tokens de renovación vigentes


# ----------------------------------------------------------------- utilidades

def normalizar(texto: str) -> str:
    """'  Métodos   numéricos ' -> 'METODOS NUMERICOS'"""
    sin_tildes = unicodedata.normalize("NFD", texto or "")
    sin_tildes = "".join(c for c in sin_tildes if unicodedata.category(c) != "Mn")
    return " ".join(sin_tildes.upper().split())


MALLAS_NORMALIZADAS = {
    cid: {normalizar(m) for m in datos["materias"]} for cid, datos in MALLAS.items()
}
# Materias del preuniversitario: no son de ninguna carrera, así que no cuentan
# para el porcentaje ni se guardan como notas de la carrera.
PREUNIVERSITARIO = {normalizar(m) for m in _DATOS_MALLAS.get("preuniversitario", [])}
PREFIJO_PREUNIVERSITARIO = normalizar(_DATOS_MALLAS.get("prefijo_preuniversitario", "PREPA"))


def es_preuniversitario(nombre: str) -> bool:
    """'PREPA 2 - FÍSICA' -> True"""
    n = normalizar(nombre)
    return n in PREUNIVERSITARIO or (bool(PREFIJO_PREUNIVERSITARIO) and n.startswith(PREFIJO_PREUNIVERSITARIO))


def es_la_misma_persona(nombre_pagina: str) -> bool:
    """Acepta 'Andrea Trujillo' para la cuenta 'Andrea Trujillo Antezana' (y al revés)."""
    pagina = set(normalizar(nombre_pagina).split())
    cuenta = set(normalizar(NOMBRE_CUENTA).split())
    if len(pagina & cuenta) < 2:
        return False
    return pagina <= cuenta or cuenta <= pagina


def nombres_leidos(gestiones) -> dict[str, str]:
    """nombre normalizado -> nombre tal como aparece en UPBnet (sin el preuniversitario)"""
    return {normalizar(m["nombre"]): m["nombre"] for g in gestiones for m in g.get("materias", [])
            if m.get("nombre") and not es_preuniversitario(m["nombre"])}


def preuniversitario_leido(gestiones) -> list[str]:
    return sorted({m["nombre"] for g in gestiones for m in g.get("materias", [])
                   if m.get("nombre") and es_preuniversitario(m["nombre"])})


def verificar(estudiante_en_pagina: str, gestiones) -> dict:
    nombres = nombres_leidos(gestiones)
    total = len(nombres)
    mismo = es_la_misma_persona(estudiante_en_pagina)

    carreras = []
    for item in CUENTA["codigos"]:
        cid = item["carrera_id"]
        coinciden = len(nombres.keys() & MALLAS_NORMALIZADAS[cid])
        fuera_de_malla = sorted(nombres[n] for n in nombres.keys() - MALLAS_NORMALIZADAS[cid])
        suficiente = total > 0 and coinciden / total >= MINIMO_COINCIDENCIA

        if not mismo:
            motivo = "Las notas leídas son de otra persona."
        elif not suficiente:
            motivo = f"Solo {coinciden} de {total} materias están en esta malla. Estas notas no son de esta carrera."
        else:
            motivo = ""

        carreras.append({
            "codigo": item["codigo"],
            "carrera": MALLAS[cid]["nombre"],
            "coinciden": coinciden,
            "total": total,
            "permitida": mismo and suficiente,
            "motivo": motivo,
            "fuera_de_malla": fuera_de_malla,
        })

    # Se sugiere la carrera con más coincidencias. Si hay empate (por ejemplo, solo
    # materias comunes de primer semestre), no se sugiere ninguna: elige el estudiante.
    permitidas = sorted((c for c in carreras if c["permitida"]), key=lambda c: -c["coinciden"])
    empate = len(permitidas) > 1 and permitidas[0]["coinciden"] == permitidas[1]["coinciden"]
    sugerida = permitidas[0]["codigo"] if permitidas and not empate else None

    return {
        "mismo_estudiante": mismo,
        "motivo": "" if mismo else (
            f"UPBnet muestra a «{estudiante_en_pagina}», pero tu cuenta de SKRIMAL es de "
            f"«{NOMBRE_CUENTA}». Solo puedes importar tus propias notas."
        ),
        "carreras": carreras,
        "sugerida": sugerida,
        "ignoradas": preuniversitario_leido(gestiones),
    }


def leer_notas_guardadas() -> dict:
    if ARCHIVO_NOTAS.exists():
        return json.loads(ARCHIVO_NOTAS.read_text(encoding="utf-8"))
    return {}


def guardar_notas(codigo: str, gestiones) -> tuple[int, list[str]]:
    cid = next(i["carrera_id"] for i in CUENTA["codigos"] if i["codigo"] == codigo)
    malla = MALLAS_NORMALIZADAS[cid]

    guardadas, faltantes = [], set()
    for g in gestiones:
        for m in g.get("materias", []):
            if es_preuniversitario(m.get("nombre", "")):
                continue  # el preuniversitario no se guarda en la carrera
            if normalizar(m.get("nombre", "")) in malla:
                guardadas.append({"gestion": g["gestion"], **m})
            else:
                faltantes.add(m.get("nombre", ""))

    todo = leer_notas_guardadas()
    todo[codigo] = {"actualizado": datetime.now().strftime("%d/%m/%Y %H:%M"), "notas": guardadas}
    ARCHIVO_NOTAS.write_text(json.dumps(todo, ensure_ascii=False, indent=2), encoding="utf-8")
    return len(guardadas), sorted(faltantes)


# ----------------------------------------------------------------- servidor

class Manejador(BaseHTTPRequestHandler):
    def _responder(self, estado: int, cuerpo, tipo="application/json"):
        datos = json.dumps(cuerpo, ensure_ascii=False).encode("utf-8")
        self.send_response(estado)
        self.send_header("Content-Type", f"{tipo}; charset=utf-8")
        self.send_header("Content-Length", str(len(datos)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(datos)

    def _error(self, estado: int, detalle: str):
        self._responder(estado, {"detail": detalle})

    def _json(self) -> dict:
        largo = int(self.headers.get("Content-Length") or 0)
        try:
            return json.loads(self.rfile.read(largo) or b"{}")
        except json.JSONDecodeError:
            return {}

    def _autenticado(self) -> bool:
        cabecera = self.headers.get("Authorization", "")
        return cabecera.startswith("Bearer ") and cabecera[7:] in TOKENS

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/api/v1/auth/me/":
            if not self._autenticado():
                return self._error(401, "Tu sesión expiró. Inicia sesión otra vez.")
            return self._responder(200, {
                "nombre": NOMBRE_CUENTA,
                "codigo": CUENTA["codigo_asignado"],
                "codigos": [{"codigo": i["codigo"], "carrera": MALLAS[i["carrera_id"]]["nombre"]} for i in CUENTA["codigos"]],
            })
        self._error(404, "Ruta no encontrada.")

    def do_POST(self):
        ruta = urlparse(self.path).path
        datos = self._json()

        # Mismo formato que apps/accounts/extension_views.py del backend real.
        if ruta == "/api/v1/auth/extension/login/":
            codigo = str(datos.get("codigo", "")).strip()
            if codigo != CUENTA["codigo_asignado"] or datos.get("password") != CUENTA["password"]:
                return self._error(401, "Código o contraseña incorrectos.")
            acceso, renovacion = secrets.token_hex(20), secrets.token_hex(20)
            TOKENS.add(acceso)
            RENOVACION.add(renovacion)
            carrera = MALLAS[CUENTA["codigos"][0]["carrera_id"]]["nombre"]
            print(f"  ✔ Inicio de sesión: {codigo}")
            return self._responder(200, {
                "usuario": {"id": 1, "nombre": NOMBRE_CUENTA},
                "contexto": {"codigo": codigo, "carrera": carrera},
                "access": acceso,
                "refresh": renovacion,
            })

        if ruta == "/api/v1/auth/extension/refresh/":
            if datos.get("refresh") not in RENOVACION:
                return self._error(401, "El acceso ha vencido.")
            acceso = secrets.token_hex(20)
            TOKENS.add(acceso)
            return self._responder(200, {"access": acceso})

        if ruta == "/api/v1/auth/extension/logout/":
            RENOVACION.discard(datos.get("refresh"))
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            return

        if not self._autenticado():
            return self._error(401, "Tu sesión expiró. Inicia sesión otra vez.")

        gestiones = datos.get("gestiones") or []
        nombre_pagina = datos.get("estudiante_en_pagina", "")

        if ruta == "/api/v1/academic-records/import/verify/":
            resultado = verificar(nombre_pagina, gestiones)
            if resultado["ignoradas"]:
                print(f"  · Preuniversitario (no cuenta): {', '.join(resultado['ignoradas'])}")
            for c in resultado["carreras"]:
                print(f"  · {c['carrera']}: {c['coinciden']}/{c['total']} → {'permitida' if c['permitida'] else 'no coincide'}")
                if c["fuera_de_malla"] and c["codigo"] == CUENTA["codigo_asignado"]:
                    print("      No están en su malla (agrégalas en mock/mallas.json si son de tu carrera):")
                    for nombre in c["fuera_de_malla"]:
                        print(f"        \"{nombre}\",")
            return self._responder(200, resultado)

        if ruta == "/api/v1/academic-records/import/":
            codigo = str(datos.get("codigo_estudiante", ""))
            if codigo not in {i["codigo"] for i in CUENTA["codigos"]}:
                return self._error(403, "Ese código de estudiante no pertenece a tu cuenta.")
            # Igual que hará Django: se vuelve a verificar, nunca se confía en la extensión.
            resultado = verificar(nombre_pagina, gestiones)
            if not resultado["mismo_estudiante"]:
                return self._error(409, resultado["motivo"])
            carrera = next(c for c in resultado["carreras"] if c["codigo"] == codigo)
            if not carrera["permitida"]:
                return self._error(409, carrera["motivo"])
            importadas, faltantes = guardar_notas(codigo, gestiones)
            print(f"  ✔ Notas importadas en {codigo}: {importadas}" + (f" · sin malla: {', '.join(faltantes)}" if faltantes else ""))
            return self._responder(200, {"importadas": importadas, "no_encontradas": faltantes,
                                         "ignoradas": preuniversitario_leido(gestiones)})

        self._error(404, "Ruta no encontrada.")

    def log_message(self, *args):
        pass  # mantiene la consola limpia; los mensajes útiles se imprimen arriba


class ServidorDual(ThreadingHTTPServer):
    """Atiende en 'localhost' tanto por IPv4 (127.0.0.1) como por IPv6 (::1)."""
    address_family = socket.AF_INET6

    def server_bind(self):
        try:
            self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        except (AttributeError, OSError):
            pass
        super().server_bind()


def main():
    # Para que los acentos y símbolos se vean bien en la consola de Windows
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    try:
        servidor = ServidorDual(("::", PUERTO), Manejador)
    except OSError:
        servidor = ThreadingHTTPServer(("127.0.0.1", PUERTO), Manejador)

    print("SKRIMAL · servidor de prueba encendido")
    print(f"  API:            http://localhost:{PUERTO}/api/v1/")
    print(f"  Cuenta:         {CUENTA['codigo_asignado']} / {CUENTA['password']}  ({NOMBRE_CUENTA})")
    print("  Para apagarlo:  Ctrl + C\n")
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor apagado.")


if __name__ == "__main__":
    main()
