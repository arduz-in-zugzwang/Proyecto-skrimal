/**
 * SKRIMAL · Lector de notas de UPBnet
 *
 * La función leerNotasUPB() se ejecuta DENTRO de la pestaña de UPBnet
 * (popup.js la inyecta con scripting.executeScript). Por eso:
 *   - todo lo que usa está definido adentro (no puede usar variables de afuera);
 *   - usa la sesión que el estudiante ya tiene abierta: nunca ve su contraseña.
 *
 * Qué hace:
 *   1. Revisa que la pestaña sea la página de Notas de UPBnet.
 *   2. Lee el nombre del estudiante que muestra UPBnet.
 *   3. Pide a UPBnet la tabla de notas e inasistencias de cada gestión del desplegable
 *      (igual que cuando el estudiante cambia de semestre).
 *   4. Devuelve todo en el formato que espera SKRIMAL.
 *
 * Respuesta:
 *   { ok: true,  estudiante_en_pagina, gestion_actual, gestiones: [{ gestion, materias: [...] }] }
 *
 *   gestion_actual es la primera opción del desplegable (la más reciente). Una materia
 *   está EN CURSO solo si es de esa gestión y todavía no tiene NFinal.
 *   { ok: false, error: "mensaje para el estudiante" }
 */
async function leerNotasUPB() {
  const URL_NOTAS_AJAX = "/pregrade/student/ajaxgetratings";
  const ESPERA_POR_GESTION_MS = 20000;
  const COLUMNAS = {
    nombre: "NOMBRE DE LA MATERIA",
    n1p: "N1P",
    n2p: "N2P",
    n3p: "N3P",
    npf: "NPF",
    nfinal: "NFINAL",
    f1p: "F1P",
    f2p: "F2P",
    f3p: "F3P",
    fpf: "FPF",
  };
  const NOTAS = ["n1p", "n2p", "n3p", "npf", "nfinal"];
  const FALTAS = ["f1p", "f2p", "f3p", "fpf"];

  const limpiar = (texto) => (texto || "").replace(/\s+/g, " ").trim();

  /** "97" -> 97 ; "", "*" o texto -> null */
  function aNota(texto) {
    const valor = limpiar(texto);
    if (!/^\d{1,3}$/.test(valor)) return null;
    const numero = Number(valor);
    return numero <= 100 ? numero : null;
  }

  /** Faltas (inasistencias): "2" -> 2 ; vacío -> null */
  function aFaltas(texto) {
    const valor = limpiar(texto);
    return /^\d{1,3}$/.test(valor) ? Number(valor) : null;
  }

  /** Busca la tabla de notas: la que tiene las columnas N1P, N2P y NPF. */
  function buscarTablaNotas(raiz) {
    for (const tabla of raiz.querySelectorAll("table")) {
      const encabezados = [...tabla.querySelectorAll("thead th")].map((th) =>
        limpiar(th.textContent).toUpperCase()
      );
      if (["N1P", "N2P", "NPF"].every((c) => encabezados.includes(c))) {
        return { tabla, encabezados };
      }
    }
    return null;
  }

  /** Convierte la tabla de UPBnet en una lista de materias. */
  function leerTabla({ tabla, encabezados }) {
    const indice = {};
    for (const [clave, titulo] of Object.entries(COLUMNAS)) {
      indice[clave] = encabezados.indexOf(titulo);
    }
    if (indice.nombre === -1) indice.nombre = 0;

    const materias = [];
    for (const fila of tabla.querySelectorAll("tbody tr")) {
      const celdas = [...fila.querySelectorAll("td")].map((td) => td.textContent);
      const nombre = limpiar(celdas[indice.nombre]);
      if (!nombre || celdas.length < 3) continue; // fila vacía o "No existen datos"

      const materia = { nombre };
      for (const clave of NOTAS) {
        materia[clave] = indice[clave] === -1 ? null : aNota(celdas[indice[clave]]);
      }
      for (const clave of FALTAS) {
        materia[clave] = indice[clave] === -1 ? null : aFaltas(celdas[indice[clave]]);
      }
      materias.push(materia);
    }
    return materias;
  }

  /** Pide a UPBnet la tabla de una gestión, igual que el desplegable "Semestre". */
  async function pedirGestion(gestion) {
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), ESPERA_POR_GESTION_MS);
    try {
      const respuesta = await fetch(URL_NOTAS_AJAX, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
        body: new URLSearchParams({ gestion, rnd: String(Date.now()) }),
        signal: control.signal,
      });
      if (!respuesta.ok) throw new Error(`UPBnet respondió ${respuesta.status}`);
      const html = await respuesta.text();
      const documento = new DOMParser().parseFromString(html, "text/html");
      const encontrada = buscarTablaNotas(documento);
      return encontrada ? leerTabla(encontrada) : [];
    } finally {
      clearTimeout(reloj);
    }
  }

  // ---------- 1. ¿Es la página de Notas de UPBnet? ----------
  if (location.hostname !== "sistemas.upb.edu") {
    return {
      ok: false,
      error: "Esta pestaña no es UPBnet. Abre UPBnet, entra a Estudiante Pregrado → Notas y vuelve a presionar el ícono de SKRIMAL.",
    };
  }

  const selector = document.getElementById("inputGestion");
  const tablaActual = buscarTablaNotas(document);
  if (!selector || !tablaActual) {
    return {
      ok: false,
      error: "Esta página de UPBnet no es la de Notas. Entra a Estudiante Pregrado → Notas y vuelve a presionar el ícono de SKRIMAL.",
    };
  }

  // ---------- 2. Nombre del estudiante ----------
  const nombreCompleto = limpiar(document.querySelector(".user-header p")?.textContent);
  const nombreCorto = limpiar(document.querySelector(".user-menu .dropdown-toggle span")?.textContent);
  const estudiante_en_pagina = nombreCompleto || nombreCorto;

  // ---------- 3. Notas de cada gestión ----------
  const gestionVisible = selector.value;
  const listaGestiones = [...selector.options].map((o) => o.value).filter(Boolean);
  const gestiones = [];

  for (const gestion of listaGestiones) {
    try {
      const materias = await pedirGestion(gestion);
      if (materias.length) gestiones.push({ gestion, materias });
    } catch (error) {
      // Si falla la gestión que está en pantalla, se usa la tabla visible.
      if (gestion === gestionVisible) {
        gestiones.push({ gestion, materias: leerTabla(tablaActual) });
      } else {
        return {
          ok: false,
          error: `UPBnet no respondió al pedir las notas de ${gestion}. Recarga la página de Notas e inténtalo otra vez.`,
        };
      }
    }
  }

  if (!gestiones.length) {
    return {
      ok: false,
      error: "UPBnet no mostró ninguna nota. Revisa que tu sesión de UPBnet siga abierta y recarga la página de Notas.",
    };
  }

  return { ok: true, estudiante_en_pagina, gestion_actual: listaGestiones[0], gestiones };
}
