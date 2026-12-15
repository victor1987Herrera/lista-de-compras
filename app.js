// Lista de compras: todo se guarda en este dispositivo (localStorage).
const CLAVE = "lista-compras-v1";
const CLAVE_HISTORIAL = "lista-compras-historial-v1";

const $ = (id) => document.getElementById(id);
const form = $("form"), entrada = $("entrada");
const ulPend = $("pendientes"), ulComp = $("comprados");

let items = cargar(CLAVE, []);
let historial = cargar(CLAVE_HISTORIAL, {}); // nombre normalizado -> { nombre, veces }
let deshacer = null, timerAviso = null, wakeLock = null;

function cargar(clave, porDefecto) {
  try { return JSON.parse(localStorage.getItem(clave)) ?? porDefecto; }
  catch { return porDefecto; }
}
function guardar() {
  localStorage.setItem(CLAVE, JSON.stringify(items));
  localStorage.setItem(CLAVE_HISTORIAL, JSON.stringify(historial));
}
const normalizar = (s) => s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const capitalizar = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// "2 leche" -> { cant: "2", nombre: "Leche" }; "1.5 kg papas" -> { cant: "1.5 kg", nombre: "Papas" }
function interpretar(texto) {
  const t = texto.trim().replace(/\s+/g, " ");
  if (!t) return null;
  const m = t.match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|gr|grs|l|lt|lts|ml|un|u|x)?\.?\s+(.+)$/i);
  if (m) {
    const unidad = m[2] && !/^(x|u|un)$/i.test(m[2]) ? " " + m[2].toLowerCase() : "";
    return { cant: m[1].replace(",", ".") + unidad, nombre: capitalizar(m[3]) };
  }
  return { cant: "", nombre: capitalizar(t) };
}

function agregar(texto) {
  // Separa por coma, pero no corta decimales como "1,5 kg".
  const partes = texto.split(/(?<!\d),(?!\d)|[;\n]/).map(interpretar).filter(Boolean);
  for (const p of partes) {
    const clave = normalizar(p.nombre);
    const existente = items.find((i) => normalizar(i.nombre) === clave);
    if (existente) {
      // Si ya estaba, vuelve a pendientes y actualiza la cantidad si se indicó.
      existente.hecho = false;
      if (p.cant) existente.cant = p.cant;
    } else {
      items.unshift({ id: nuevoId(), nombre: p.nombre, cant: p.cant, hecho: false });
    }
    const h = historial[clave] || { nombre: p.nombre, veces: 0 };
    h.veces++; h.nombre = p.nombre;
    historial[clave] = h;
  }
  guardar(); pintar();
}

function alternar(id) {
  const it = items.find((i) => i.id === id);
  if (!it) return;
  it.hecho = !it.hecho;
  if (navigator.vibrate) navigator.vibrate(15);
  guardar(); pintar();
}

function borrar(id) {
  const idx = items.findIndex((i) => i.id === id);
  if (idx < 0) return;
  const [quitado] = items.splice(idx, 1);
  guardar(); pintar();
  avisar(`"${quitado.nombre}" eliminado`, () => { items.splice(idx, 0, quitado); });
}

function limpiarComprados() {
  const comprados = items.filter((i) => i.hecho);
  if (!comprados.length) return;
  const antes = items.slice();
  items = items.filter((i) => !i.hecho);
  guardar(); pintar();
  avisar(`${comprados.length} producto(s) quitados`, () => { items = antes; });
}

function avisar(texto, accionDeshacer) {
  deshacer = accionDeshacer;
  $("avisoTexto").textContent = texto;
  $("aviso").hidden = false;
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => { $("aviso").hidden = true; deshacer = null; }, 5000);
}

function crearFila(it) {
  const li = document.createElement("li");
  li.className = "item";
  const marcar = document.createElement("button");
  marcar.className = "marcar";
  marcar.type = "button";
  marcar.setAttribute("aria-label", (it.hecho ? "Desmarcar " : "Marcar ") + it.nombre);
  const caja = document.createElement("span");
  caja.className = "caja";
  caja.textContent = it.hecho ? "✓" : "";
  const nombre = document.createElement("span");
  nombre.className = "nombre";
  nombre.textContent = it.nombre;
  marcar.append(caja, nombre);
  if (it.cant) {
    const cant = document.createElement("span");
    cant.className = "cant";
    cant.textContent = it.cant;
    marcar.append(cant);
  }
  marcar.addEventListener("click", () => alternar(it.id));
  const del = document.createElement("button");
  del.className = "borrar";
  del.type = "button";
  del.textContent = "✕";
  del.setAttribute("aria-label", "Eliminar " + it.nombre);
  del.addEventListener("click", () => borrar(it.id));
  li.append(marcar, del);
  return li;
}

function pintar() {
  const pend = items.filter((i) => !i.hecho);
  const comp = items.filter((i) => i.hecho);
  ulPend.replaceChildren(...pend.map(crearFila));
  ulComp.replaceChildren(...comp.map(crearFila));
  $("tituloComprados").hidden = comp.length === 0;
  $("vacio").hidden = items.length > 0;
  $("btnLimpiar").disabled = comp.length === 0;
  $("resumen").textContent = items.length === 0
    ? "Nada pendiente"
    : pend.length === 0
      ? `¡Listo! Tienes los ${comp.length} productos 🎉`
      : `${pend.length} por comprar · ${comp.length} en el carro`;
  pintarSugerencias();
}

function pintarSugerencias() {
  const enLista = new Set(items.map((i) => normalizar(i.nombre)));
  const top = Object.entries(historial)
    .filter(([clave]) => !enLista.has(clave))
    .sort((a, b) => b[1].veces - a[1].veces)
    .slice(0, 10);
  $("sugerencias").replaceChildren(...top.map(([, h]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.textContent = h.nombre;
    b.addEventListener("click", () => agregar(h.nombre));
    return b;
  }));
}

function textoLista() {
  const pend = items.filter((i) => !i.hecho);
  return "🛒 Lista de compras\n" + pend.map((i) => `• ${i.nombre}${i.cant ? " (" + i.cant + ")" : ""}`).join("\n");
}

async function compartir() {
  if (!items.some((i) => !i.hecho)) { avisar("No hay nada pendiente para compartir"); return; }
  const texto = textoLista();
  if (navigator.share) {
    try { await navigator.share({ text: texto }); } catch { /* cancelado */ }
  } else {
    try { await navigator.clipboard.writeText(texto); avisar("Lista copiada al portapapeles"); }
    catch { window.open("https://wa.me/?text=" + encodeURIComponent(texto)); }
  }
}

// Mantener la pantalla encendida mientras compras.
async function alternarPantalla() {
  const btn = $("btnPantalla");
  if (!("wakeLock" in navigator)) { avisar("Tu navegador no permite esta opción"); return; }
  if (wakeLock) { await wakeLock.release(); wakeLock = null; btn.setAttribute("aria-pressed", "false"); return; }
  try {
    wakeLock = await navigator.wakeLock.request("screen");
    btn.setAttribute("aria-pressed", "true");
    wakeLock.addEventListener("release", () => { if (document.visibilityState === "visible") { wakeLock = null; btn.setAttribute("aria-pressed", "false"); } });
  } catch { avisar("No se pudo mantener la pantalla encendida"); }
}
document.addEventListener("visibilitychange", async () => {
  if (wakeLock && document.visibilityState === "visible") {
    try { wakeLock = await navigator.wakeLock.request("screen"); } catch {}
  }
});

form.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!entrada.value.trim()) return;
  agregar(entrada.value);
  entrada.value = "";
  entrada.focus();
});
$("btnLimpiar").addEventListener("click", limpiarComprados);
$("btnCompartir").addEventListener("click", compartir);
$("btnPantalla").addEventListener("click", alternarPantalla);
$("avisoDeshacer").addEventListener("click", () => {
  if (deshacer) { deshacer(); guardar(); pintar(); }
  deshacer = null;
  $("aviso").hidden = true;
});
// Sincroniza si la app está abierta en dos pestañas.
window.addEventListener("storage", () => {
  items = cargar(CLAVE, []); historial = cargar(CLAVE_HISTORIAL, {}); pintar();
});

pintar();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
