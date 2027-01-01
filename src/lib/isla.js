// Byte's island: his face and one line about the next outing on the home (ByteIsla.js), and what the island of the desktop
// program says (src-tauri/isla, docs/sdd/TASK-043.md). Rest = the next outing; notice = from 15 minutes before it until it starts.
import { escrita, lang, mayuscula, tx } from "./t.js";

const MIN = 60000;
const BYTE = "/manual/byte-buddy-face.js";

// Only these services are outings (a product or a plan's monthly charge is not). varios = different ones at the same time.
const TIPO = {
  paseo: (q) => tx("El paseo de %1", q), guarderia: (q) => tx("La guardería de %1", q), bano: (q) => tx("El baño de %1", q),
  corte: (q) => tx("El corte de garras de %1", q), adiestramiento: (q) => tx("El adiestramiento de %1", q), veterinaria: (q) => tx("La cita veterinaria de %1", q),
};
const varios = (q) => tx("La salida de %1", q); // different ones at the same time
// What the island of the program says when it knows nothing: before the first read, signed out, or with the app closed.
const nada = () => ({ nada: tx("Entra a DevDogs y te cuento qué hay hoy."), lang });

// Outing times are Colombian local time (UTC-5 all year), whatever the time zone of the device.
export const fechaCo = (ms) => new Date(ms - 300 * MIN).toISOString().slice(0, 10);

// "hoy" or "mañana"; undefined for any other day.
const cerca = (fecha, ahora) => [tx("hoy"), tx("mañana")][[0, 1440].findIndex((m) => fecha === fechaCo(ahora + m * MIN))];
const dia = (fecha, forma) => escrita(new Date(fecha + "T12:00:00-05:00"), { timeZone: "America/Bogota", day: "numeric", ...forma });

const anio = (fecha, ahora) => (fecha.slice(0, 4) < fechaCo(ahora).slice(0, 4) ? "numeric" : undefined); // only a past year is said

// The day of an outing in a short label: "Hoy", "Mañana", "Lun 4 ene"; with its year when it is of a past year.
export function diaCorto(fecha, ahora = Date.now()) {
  if (!fecha) return "";
  return mayuscula(cerca(fecha, ahora) || dia(fecha, { weekday: "short", month: "short", year: anio(fecha, ahora) }).replace(/ de /g, " "));
}

// The same day for whoever hears it (docs/sdd/TASK-051.md): "Lunes 4 de enero".
export const diaLargo = (fecha, ahora = Date.now()) => (fecha ? mayuscula(dia(fecha, { weekday: "long", month: "long", year: anio(fecha, ahora) })) : "");

// A name is typed by a user: cut, so that the countdown never leaves the island.
function corto(nombre) {
  const letras = [...nombre.trim()];
  return letras.length > 24 ? letras.slice(0, 23).join("") + "…" : letras.join("");
}

// What the island says at `ahora` (ms). filas = [{ fecha, hora, tipo, estado, perro, perroId, mensual }]. falta = minutes
// to the start, clave = its instant (0 without outing), aviso = "" out of the last 15 minutes. titulo = whose outing, corto = when,
// without naming anybody, cuenta = the same in the last 15 minutes; luego = the three outings after it.
export function islaVista(filas, ahora) {
  const porHora = new Map();
  for (const f of filas) {
    if (f.estado !== "programado" || f.mensual || !TIPO[f.tipo]) continue;
    const i = Date.parse(`${f.fecha}T${f.hora}:00-05:00`); // NaN without a time
    if (i > ahora) porHora.set(i, [...(porHora.get(i) || []), f]);
  }
  if (!porHora.size) return { reposo: tx("Todo tranquilo por ahora."), aviso: "", falta: Infinity, clave: 0, titulo: "", corto: "", cuenta: "", luego: [] };
  const [[inicio, salen], ...resto] = [...porHora].sort((a, b) => a[0] - b[0]);
  const quienes = (fs) => {
    const perros = [...new Map(fs.map((f) => [f.perroId, corto(f.perro)])).values()];
    return perros.length > 2 ? tx("%1 y %2\u00a0más", perros[0], perros.length - 1) : perros.length > 1 ? tx("%1 y %2", ...perros) : perros[0]; // a number never ends a line
  };
  const cuando = (f) => `${diaCorto(f.fecha, ahora)}\u00a0${f.hora}`;
  const uno = salen[0], falta = Math.ceil((inicio - ahora) / MIN), pronto = falta <= 15;
  const titulo = (salen.every((f) => f.tipo === uno.tipo) ? TIPO[uno.tipo] : varios)(quienes(salen)), en = tx("en %1\u00a0min", falta), cercano = cerca(uno.fecha, ahora);
  return {
    reposo: cercano ? tx("%1 es %2 a las %3", titulo, cercano, uno.hora) : tx("%1 es el %2 a las %3", titulo, dia(uno.fecha, { weekday: "long", month: "long" }), uno.hora),
    aviso: pronto ? tx("%1 es %2", titulo, en) : "", falta, clave: inicio,
    titulo, corto: cuando(uno), cuenta: pronto ? mayuscula(en) : "", luego: resto.slice(0, 3).map(([, fs]) => cuando(fs[0]) + " " + quienes(fs)),
  };
}

// The dogs that go out in a group not started yet. The group's own state counts too: "Iniciar" changes it at once,
// and without signal the dogs' rows stay as they were.
export function salidasPaseador(grupos, perros) {
  const estado = new Map(grupos.map((g) => [g.gkey, g.estado]));
  return perros.filter((p) => !p.celo && !p.contagio && estado.get(p.gkey) === "programado").map((p) => ({ ...p, perro: p.nombre }));
}

// ---- What is on screen ----
let filas = [], rol = "", leidoEn = 0, pedidoEn = 0, avisada = 0;
let pagina = null, reloj = 0; // the island on the home
// The program's island is another window: it asks here every few seconds, also with the app's window hidden.
let programa = "isTauri" in globalThis ? new BroadcastChannel("byte") : null;
if (programa) programa.onmessage = tic;
// Signing out: it names nobody from this moment, before the server answers. The page is loaded again right after.
export function islaOlvida() {
  if (!programa) return;
  programa.postMessage(nada());
  programa.close();
  programa = null;
  filas = [];
}

// Fed by effects of the stores, not of a page: the island of the program outlives the route. The first call brings what the
// device had, not a read.
function datos(nuevas, quien) {
  leidoEn = rol ? Date.now() : 0;
  rol = quien;
  filas = nuevas;
  tic();
}
export function islaCliente(misPaseos) { datos(misPaseos, "cliente"); }
export function islaPaseador(grupos, perros) { datos(salidasPaseador(grupos, perros), "paseador"); }
// From its own bridge, which goes on reading when its page leaves (IslaEmpresaBridge.js). Without a store there is no
// "what the device had": the role goes first, and its first call counts as a read too.
export function islaEmpresa(salidas) { rol = "empresa"; datos(salidas, "empresa"); }

function tic() {
  const casa = pagina && pagina.isConnected && !document.hidden ? pagina : null;
  if (!casa && !programa) return; // nobody is looking: no work and no reads
  const ahora = Date.now(), v = islaVista(filas, ahora);
  // An outing may have been cancelled or moved since the last read. Read again a minute before its notice, every 5
  // minutes until it starts, and every half hour the rest of the time. Only the outings ("isla:refresh"): a full
  // "supa:refresh" costs more and would undo a schedule being edited.
  if (navigator.onLine && ahora - leidoEn > (v.falta <= 16 ? 5 : 30) * MIN && ahora - pedidoEn > 5 * MIN) {
    pedidoEn = ahora;
    window.dispatchEvent(new Event("isla:refresh"));
  }
  // A new notice waits a few seconds for the read on its way (a computer that wakes up with the data of last night).
  const espera = v.clave !== avisada && leidoEn < pedidoEn && ahora - pedidoEn < 8000;
  const aviso = espera ? "" : v.aviso;
  // "Nothing ahead" needs a read of today; until then, only the face.
  const texto = aviso || (v.clave || fechaCo(leidoEn) === fechaCo(ahora) ? v.reposo : "");
  if (programa) programa.postMessage({ ...nada(), ...(rol && { titulo: v.titulo || texto, cuando: v.corto, aviso: aviso && v.cuenta, luego: v.luego }) });
  if (!casa) return;
  casa.classList.toggle("dd-isla-aviso", !!aviso);
  poner(casa.querySelector(".dd-isla-texto"), texto);
  if (aviso && v.clave !== avisada) {
    avisada = v.clave;
    // Screen readers hear a notice once, not every minute: the region exists before its text and is emptied after.
    const voz = casa.querySelector(".dd-isla-voz");
    setTimeout(() => { voz.textContent = texto; }, 1000);
    setTimeout(() => { voz.textContent = ""; }, 9000);
  }
}

function poner(el, texto) { if (el.textContent !== texto) el.textContent = texto; }

function montar(el) {
  el.classList.add("dd-isla");
  if (!customElements.get("byte-buddy") && !document.querySelector(`script[src="${BYTE}"]`)) {
    const s = document.createElement("script");
    s.src = BYTE;
    document.head.append(s);
  }
  if (!leidoEn) pedidoEn = Date.now(); // the first read of the page is on its way
  if (!reloj) {
    reloj = setInterval(tic, 10000);
    document.addEventListener("visibilitychange", tic);
  }
  setTimeout(() => { // el is placed in the page after mount
    // The walker's home has his round face beside what he says (docs/sdd/TASK-049.md); the others, the island.
    el.innerHTML = `<byte-buddy ${el.closest(".dd-ini") ? "sin-fondo" : 'mode="isla" toggle="off"'} quieto></byte-buddy><p class="dd-isla-texto"></p><p role="status" class="dd-isla-voz"></p>`;
    pagina = el;
    tic();
  });
}
if (typeof window !== "undefined") globalThis.__ddIsla = montar; // ByteIsla.js cannot import

// "Mantener a la vista" is only of the phone app: it puts the widget on the home screen (telefono.ts). The desktop program has
// its three choices beside it (barra.js), and a browser has none.
export const islaPuede = () => "Capacitor" in globalThis;
export function islaFijar() { globalThis.__ddByteFijar(); }
