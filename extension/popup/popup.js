/**
 * SKRIMAL · Popup de la extensión
 *
 * Al abrir la extensión, revisa en qué página está el estudiante:
 *   - Si está en UPBnet → Notas: lee sus notas automáticamente.
 *   - Si no: le muestra un solo botón para ir a sus notas.
 *
 * Pantallas:
 *   login     -> entra con su cuenta de SKRIMAL (no la de UPBnet).
 *   abrir     -> Paso 1: ir a la página de Notas de UPBnet.
 *   leyendo   -> mientras lee las notas.
 *   revisar   -> Paso 2: ve sus notas y en qué carrera se guardarán.
 *   problema  -> algo impidió continuar; explica qué hacer.
 *   listo     -> Paso 3: notas guardadas.
 *
 * Endpoints de Django que usa (detalle en extension/README.md):
 *   POST /api/v1/auth/extension/login/            (app accounts, sin cookies)
 *   POST /api/v1/auth/extension/refresh/          (app accounts)
 *   POST /api/v1/auth/extension/logout/           (app accounts)
 *   POST /api/v1/academic-records/import/verify/  (app academics)
 *   POST /api/v1/academic-records/import/         (app academics)
 */

// Firefox usa `browser`; Chrome y Edge, `chrome`. Los dos devuelven promesas en MV3.
const api = globalThis.browser ?? globalThis.chrome;

const API_POR_DEFECTO = "http://localhost:8000";
const URL_NOTAS_UPBNET = "https://sistemas.upb.edu/pregrade/student/ratings";
const ESPERA_UPBNET_MS = 90000;

const $ = (id) => document.getElementById(id);

let pestanaActual = null;   // pestaña donde se abrió la extensión
let abrirEnMisma = false;   // true si ya está en UPBnet, pero no en Notas
let notasLeidas = null;     // lo que devolvió leerNotasUPB()
let verificacion = null;    // lo que respondió /api/v1/academic-records/import/verify/
let carreraElegida = null;

// ======================================================= utilidades

const PASO_DE = { abrir: 1, leyendo: 1, revisar: 2, problema: 2, listo: 3 };

function mostrarPantalla(nombre) {
  for (const p of ["login", "abrir", "leyendo", "revisar", "problema", "listo"]) {
    $(`pantalla-${p}`).hidden = p !== nombre;
  }
  $("usuario").hidden = nombre === "login";

  const paso = PASO_DE[nombre];
  $("pasos").hidden = !paso;
  for (const li of $("pasos").children) {
    const n = Number(li.dataset.paso);
    li.className = n === paso ? "actual" : n < paso ? "hecho" : "";
  }
  limpiarMensaje();
}

function mostrarMensaje(texto, tipo = "error") {
  const p = $("mensaje");
  p.textContent = texto;
  p.className = `mensaje ${tipo}`;
  p.hidden = !texto;
}

function limpiarMensaje() {
  mostrarMensaje("");
}

function mostrarProblema(titulo, texto, detalle = null) {
  $("problema-titulo").textContent = titulo;
  $("problema-texto").textContent = texto;

  // Lista opcional (por ejemplo, materias que no están en la malla)
  $("problema-detalle").hidden = !detalle || !detalle.items.length;
  if (detalle) {
    $("problema-detalle-titulo").textContent = detalle.titulo;
    $("problema-lista").replaceChildren(
      ...detalle.items.map((texto) => Object.assign(document.createElement("li"), { textContent: texto }))
    );
  }
  mostrarPantalla("problema");
}

function cargando(boton, activo) {
  boton.disabled = activo;
  boton.classList.toggle("cargando", activo);
}

const quitarBarraFinal = (url) => url.replace(/\/+$/, "");

const CLAVES_SESION = ["access", "refresh", "nombre", "codigo"];

async function leerAlmacen() {
  const datos = await api.storage.local.get(["apiUrl", ...CLAVES_SESION]);
  return { ...datos, apiUrl: datos.apiUrl || API_POR_DEFECTO };
}

/** El token de acceso dura 15 minutos: pide uno nuevo con el de renovación. */
async function renovarAcceso() {
  const { apiUrl, refresh } = await leerAlmacen();
  if (!refresh) return false;
  try {
    const respuesta = await fetch(quitarBarraFinal(apiUrl) + "/api/v1/auth/extension/refresh/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
    });
    if (!respuesta.ok) return false;
    const { access } = await respuesta.json();
    await api.storage.local.set({ access });
    return true;
  } catch (_) {
    return false;
  }
}

/** Llama a la API de SKRIMAL. Lanza un Error con un mensaje para el estudiante. */
async function llamarApi(ruta, opciones = {}, reintentar = true) {
  const { apiUrl, access } = await leerAlmacen();
  let respuesta;
  try {
    respuesta = await fetch(quitarBarraFinal(apiUrl) + ruta, {
      ...opciones,
      headers: {
        "Content-Type": "application/json",
        ...(access ? { Authorization: `Bearer ${access}` } : {}),
      },
    });
  } catch (_) {
    throw new Error("No se pudo conectar con SKRIMAL. Revisa que el servidor esté encendido y vuelve a intentarlo.");
  }

  let cuerpo = null;
  try {
    cuerpo = await respuesta.json();
  } catch (_) {
    /* respuesta sin JSON */
  }

  if (respuesta.status === 401 && access) {
    if (reintentar && (await renovarAcceso())) return llamarApi(ruta, opciones, false);
    await api.storage.local.remove(CLAVES_SESION);
    mostrarPantalla("login");
    mostrarMensaje("Tu sesión de SKRIMAL terminó. Inicia sesión otra vez.");
    const error = new Error("");
    error.sesionTerminada = true;
    throw error;
  }
  if (!respuesta.ok) {
    throw new Error((cuerpo && cuerpo.detail) || "SKRIMAL no pudo completar la solicitud. Inténtalo más tarde.");
  }
  return cuerpo;
}

function pintarUsuario(nombre, codigo) {
  $("usuario-nombre").textContent = nombre;
  $("usuario-codigo").textContent = `Código ${codigo}`;
}

const contar = (gestiones) => gestiones.reduce((total, g) => total + g.materias.length, 0);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// ======================================================= inicio

async function iniciar() {
  const { access, nombre, codigo, apiUrl } = await leerAlmacen();
  $("campo-api").value = apiUrl;

  if (!access) {
    mostrarPantalla("login");
    return;
  }

  pintarUsuario(nombre, codigo);
  await revisarPestana();
}

/** Revisa la pestaña abierta y decide: leer las notas o pedir que abra Notas. */
async function revisarPestana() {
  notasLeidas = verificacion = carreraElegida = null;
  abrirEnMisma = false;

  [pestanaActual] = await api.tabs.query({ active: true, currentWindow: true });

  let lugar = { upbnet: false, notas: false };
  try {
    const [resultado] = await api.scripting.executeScript({
      target: { tabId: pestanaActual.id },
      func: () => ({
        upbnet: location.hostname === "sistemas.upb.edu",
        notas: !!document.getElementById("inputGestion") &&
          [...document.querySelectorAll("thead th")].some((th) => th.textContent.trim().toUpperCase() === "N1P"),
      }),
    });
    lugar = (resultado && resultado.result) || lugar;
  } catch (_) {
    // Páginas donde el navegador no deja entrar (pestaña nueva, ajustes…): no es UPBnet.
  }

  if (lugar.upbnet && lugar.notas) {
    await leerNotas();
  } else {
    abrirEnMisma = lugar.upbnet;
    mostrarPantalla("abrir");
  }
}

// ======================================================= iniciar sesión

$("form-login").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const codigo = $("campo-codigo").value.trim();
  const password = $("campo-password").value;
  const apiUrl = quitarBarraFinal($("campo-api").value.trim() || API_POR_DEFECTO);

  if (!codigo || !password) {
    mostrarMensaje("Escribe tu código de estudiante y tu contraseña de SKRIMAL.");
    return;
  }

  const boton = $("btn-entrar");
  cargando(boton, true);
  limpiarMensaje();
  try {
    await api.storage.local.set({ apiUrl });
    await api.storage.local.remove(CLAVES_SESION);
    const sesion = await llamarApi("/api/v1/auth/extension/login/", {
      method: "POST",
      body: JSON.stringify({ codigo, password }),
    });
    const usuario = { nombre: sesion.usuario.nombre, codigo: sesion.contexto.codigo };
    await api.storage.local.set({ access: sesion.access, refresh: sesion.refresh, ...usuario });
    $("campo-password").value = "";
    pintarUsuario(usuario.nombre, usuario.codigo);
    await revisarPestana();
  } catch (error) {
    if (!error.sesionTerminada) mostrarMensaje(error.message);
  } finally {
    cargando(boton, false);
  }
});

$("btn-salir").addEventListener("click", async () => {
  const { apiUrl, refresh } = await leerAlmacen();
  if (refresh) {
    // Revoca la sesión en SKRIMAL; si el servidor no responde, igual se cierra aquí.
    fetch(quitarBarraFinal(apiUrl) + "/api/v1/auth/extension/logout/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
    }).catch(() => {});
  }
  await api.storage.local.remove(CLAVES_SESION);
  notasLeidas = verificacion = carreraElegida = null;
  mostrarPantalla("login");
  mostrarMensaje("Cerraste sesión en la extensión.", "ok");
});

// ======================================================= paso 1: abrir notas y leer

$("btn-abrir-notas").addEventListener("click", async () => {
  if (abrirEnMisma && pestanaActual) {
    await api.tabs.update(pestanaActual.id, { url: URL_NOTAS_UPBNET });
  } else {
    await api.tabs.create({ url: URL_NOTAS_UPBNET });
  }
  window.close();
});

async function leerNotas() {
  mostrarPantalla("leyendo");

  try {
    const lectura = Promise.resolve(
      api.scripting.executeScript({ target: { tabId: pestanaActual.id }, func: leerNotasUPB })
    );
    const limite = new Promise((_, rechazar) =>
      setTimeout(() => rechazar(new Error("UPBnet tardó demasiado en responder. Recarga la página de Notas y vuelve a presionar el ícono de SKRIMAL.")), ESPERA_UPBNET_MS)
    );
    const [resultado] = await Promise.race([lectura, limite]);
    const datos = resultado && resultado.result;

    if (!datos) throw new Error("No se pudo leer la página. Recarga UPBnet y vuelve a presionar el ícono de SKRIMAL.");
    if (!datos.ok) throw new Error(datos.error);
    notasLeidas = datos;
  } catch (error) {
    mostrarProblema("No pudimos leer tus notas", error.message);
    return;
  }

  try {
    verificacion = await llamarApi("/api/v1/academic-records/import/verify/", {
      method: "POST",
      body: JSON.stringify({
        estudiante_en_pagina: notasLeidas.estudiante_en_pagina,
        gestiones: notasLeidas.gestiones,
      }),
    });
  } catch (error) {
    if (!error.sesionTerminada) mostrarProblema("No pudimos conectar con SKRIMAL", error.message);
    return;
  }

  if (verificacion.mismo_estudiante === false) {
    mostrarProblema("Estas notas no son tuyas", verificacion.motivo);
    return;
  }

  const permitidas = verificacion.carreras.filter((c) => c.permitida);
  if (!permitidas.length) {
    const mejor = verificacion.carreras.reduce((a, b) => (b.coinciden > a.coinciden ? b : a));
    const fuera = mejor.fuera_de_malla || [];
    mostrarProblema(
      "Estas notas no coinciden con tu carrera",
      `Solo ${mejor.coinciden} de ${mejor.total} materias están en la malla de ${mejor.carrera}. Revisa que hayas iniciado sesión con tu propia cuenta.`,
      { titulo: `Ver las ${plural(fuera.length, "materia", "materias")} que no están en la malla`, items: fuera }
    );
    return;
  }

  pintarRevision(permitidas);
  mostrarPantalla("revisar");
}

$("btn-reintentar").addEventListener("click", revisarPestana);

// ======================================================= paso 2: revisar

/** Estado de una materia para mostrarlo en la lista. */
function estadoMateria(materia, gestion, prepa) {
  if (prepa.has(materia.nombre)) return { texto: "Prepa · no cuenta", clase: "vacia" };
  if (materia.nfinal !== null) return { texto: String(materia.nfinal), clase: "" };
  if (gestion === notasLeidas.gestion_actual) return { texto: "En curso", clase: "en-curso" };
  return { texto: "Sin nota final", clase: "vacia" };
}

function pintarRevision(permitidas) {
  const { gestiones, gestion_actual } = notasLeidas;
  const prepa = new Set(verificacion.ignoradas || []);

  // Solo se cuentan las materias de la carrera (sin el preuniversitario)
  const deCarrera = gestiones
    .map((g) => ({ ...g, materias: g.materias.filter((m) => !prepa.has(m.nombre)) }))
    .filter((g) => g.materias.length);
  const enCurso = deCarrera
    .filter((g) => g.gestion === gestion_actual)
    .flatMap((g) => g.materias)
    .filter((m) => m.nfinal === null).length;

  let resumen = `Encontramos ${plural(contar(deCarrera), "materia", "materias")} de tu carrera en ${plural(deCarrera.length, "semestre", "semestres")}`;
  resumen += enCurso ? `, ${enCurso} en curso este semestre.` : ".";
  if (prepa.size) resumen += ` Las ${plural(prepa.size, "materia", "materias")} del preuniversitario no se cuentan.`;
  $("resumen-lectura").textContent = resumen;

  // ¿Dónde se guardan?
  carreraElegida = null;
  const lista = $("lista-carreras");
  lista.replaceChildren();

  if (permitidas.length === 1) {
    const carrera = permitidas[0];
    $("destino-carrera").textContent = carrera.carrera;
    $("destino-detalle").textContent = `Código ${carrera.codigo} · ${carrera.coinciden} de ${carrera.total} materias son de esta carrera.`;
    $("destino-unico").hidden = false;
    $("destino-elegir").hidden = true;
    elegirCarrera(carrera.codigo);
  } else {
    $("destino-unico").hidden = true;
    $("destino-elegir").hidden = false;
    for (const carrera of permitidas) {
      const tarjeta = document.createElement("button");
      tarjeta.type = "button";
      tarjeta.className = "carrera";
      tarjeta.setAttribute("role", "radio");
      tarjeta.setAttribute("aria-checked", "false");
      tarjeta.dataset.codigo = carrera.codigo;

      const titulo = document.createElement("div");
      titulo.className = "carrera-titulo";
      titulo.textContent = carrera.carrera;
      const detalle = document.createElement("div");
      detalle.className = "carrera-detalle";
      detalle.textContent = `Código ${carrera.codigo} · ${carrera.coinciden} de ${carrera.total} materias son de esta carrera.`;

      tarjeta.append(titulo, detalle);
      tarjeta.addEventListener("click", () => elegirCarrera(carrera.codigo));
      lista.append(tarjeta);
    }
    const sugerida = permitidas.find((c) => c.codigo === verificacion.sugerida);
    if (sugerida) {
      $("titulo-elegir").textContent = "¿En qué carrera quieres guardarlas?";
      $("ayuda-elegir").hidden = true;
      elegirCarrera(sugerida.codigo);
    } else {
      // Empate: las materias están en las dos mallas. Elige el estudiante.
      $("titulo-elegir").textContent = "¿De cuál de tus carreras son estas notas?";
      $("ayuda-elegir").hidden = false;
      $("btn-enviar").disabled = true;
    }
  }

  // Notas leídas, por semestre
  const contenedor = $("lista-gestiones");
  contenedor.replaceChildren();
  for (const g of gestiones) {
    const bloque = document.createElement("div");
    bloque.className = "gestion";
    const titulo = document.createElement("h3");
    const soloPrepa = g.materias.every((m) => prepa.has(m.nombre));
    titulo.textContent = g.gestion +
      (g.gestion === gestion_actual ? " · Semestre actual" : soloPrepa ? " · Preuniversitario" : "");
    const tabla = document.createElement("table");
    for (const m of g.materias) {
      const fila = tabla.insertRow();
      fila.insertCell().textContent = m.nombre;
      const nota = fila.insertCell();
      const estado = estadoMateria(m, g.gestion, prepa);
      nota.textContent = estado.texto;
      nota.className = estado.clase;
      const faltas = ["f1p", "f2p", "f3p", "fpf"].reduce((t, c) => t + (m[c] || 0), 0);
      const celdaFaltas = fila.insertCell();
      celdaFaltas.className = "faltas";
      celdaFaltas.textContent = faltas ? plural(faltas, "falta", "faltas") : "";
    }
    bloque.append(titulo, tabla);
    contenedor.append(bloque);
  }
}

function elegirCarrera(codigo) {
  carreraElegida = codigo;
  for (const tarjeta of $("lista-carreras").children) {
    tarjeta.setAttribute("aria-checked", String(tarjeta.dataset.codigo === codigo));
  }
  $("btn-enviar").disabled = false;
}

$("btn-enviar").addEventListener("click", async () => {
  const boton = $("btn-enviar");
  cargando(boton, true);
  limpiarMensaje();
  try {
    const respuesta = await llamarApi("/api/v1/academic-records/import/", {
      method: "POST",
      body: JSON.stringify({
        codigo_estudiante: carreraElegida,
        origen: "EXTENSION",
        capturado_en: new Date().toISOString(),
        estudiante_en_pagina: notasLeidas.estudiante_en_pagina,
        gestion_actual: notasLeidas.gestion_actual,
        gestiones: notasLeidas.gestiones,
      }),
    });
    pintarResultado(respuesta);
    mostrarPantalla("listo");
  } catch (error) {
    if (!error.sesionTerminada) mostrarMensaje(error.message);
  } finally {
    cargando(boton, false);
  }
});

// ======================================================= paso 3: listo

function pintarResultado({ importadas, no_encontradas = [] }) {
  const carrera = verificacion.carreras.find((c) => c.codigo === carreraElegida);
  $("resultado-texto").textContent =
    `Guardamos ${plural(importadas, "materia", "materias")} en ${carrera ? carrera.carrera : "tu carrera"}. Tu malla ya muestra tu progreso real.`;

  $("resultado-faltantes").hidden = no_encontradas.length === 0;
  const lista = $("lista-faltantes");
  lista.replaceChildren();
  for (const nombre of no_encontradas) {
    const li = document.createElement("li");
    li.textContent = nombre;
    lista.append(li);
  }
}

$("btn-cerrar").addEventListener("click", () => window.close());

iniciar();
