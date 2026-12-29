// Byte's island: his face and one line about the next outing, drawn the same on the home (ByteIsla.js) and in the
// small window that stays above the other programs (Document Picture-in-Picture). Rest = the next outing; notice =
// from 15 minutes before it until it starts. Never the "isla-abierta" of the component: it draws a simulated route.
const MIN = 60000;
const BYTE = "/manual/byte-buddy-face.js";

// Only these services are outings (a product or a plan's monthly charge is not). varios = different ones at the same time.
const TXT = {
  es: {
    tipo: { paseo: "El paseo de", guarderia: "La guardería de", bano: "El baño de", corte: "El corte de garras de", adiestramiento: "El adiestramiento de", veterinaria: "La cita veterinaria de" },
    varios: "La salida de", y: " y ", mas: "\u00a0más", // a number never ends a line
    en: (min) => `es en ${min}\u00a0min`,
    cuando: (dia, hora) => `es ${dia} a las ${hora}`,
    nada: "Todo tranquilo por ahora.", // true also with a booking that has no time, which the page does count
  },
  // Only the walker's portal has it, and his outings are always of today.
  en: {
    tipo: { paseo: "The walk with", guarderia: "Daycare for", bano: "The bath for", corte: "The nail trim for", adiestramiento: "Training with", veterinaria: "The vet visit for" },
    varios: "The outing with", y: " and ", mas: "\u00a0more",
    en: (min) => `is in ${min}\u00a0min`,
    cuando: (_dia, hora) => `is today at ${hora}`,
    nada: "All quiet for now.",
  },
};

// Outing times are Colombian local time (UTC-5 all year), whatever the time zone of the device.
export const fechaCo = (ms) => new Date(ms - 300 * MIN).toISOString().slice(0, 10);

function diaDe(fecha, inicio, ahora) {
  if (fecha === fechaCo(ahora)) return "hoy";
  if (fecha === fechaCo(ahora + 1440 * MIN)) return "mañana";
  return "el " + new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", weekday: "long", day: "numeric", month: "long" }).format(inicio).replace(",", "");
}

// The day of an outing in a short label: "Hoy", "Mañana", "Lun 4 ene"; with its year when it is of a past year.
export function diaCorto(fecha, ahora = Date.now()) {
  if (!fecha) return "";
  const t = new Date(fecha + "T12:00:00-05:00"), year = fecha.slice(0, 4) < fechaCo(ahora).slice(0, 4) ? "numeric" : undefined;
  const s = [0, 1440].some((m) => fecha === fechaCo(ahora + m * MIN)) ? diaDe(fecha, t, ahora)
    : new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", weekday: "short", day: "numeric", month: "short", year }).format(t).replace(/,|\.| de/g, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// A name is typed by a user: cut, so that the countdown never leaves the island.
function corto(nombre) {
  const letras = [...nombre.trim()];
  return letras.length > 24 ? letras.slice(0, 23).join("") + "…" : letras.join("");
}

// What the island says at `ahora` (ms). filas = [{ fecha, hora, tipo, estado, perro, perroId, mensual }]. falta = minutes
// to the start, clave = its instant (0 without outing), aviso = "" out of the last 15 minutes.
export function islaVista(filas, ahora, lang) {
  const t = TXT[lang];
  let inicio = Infinity, salen = [];
  for (const f of filas) {
    if (f.estado !== "programado" || f.mensual || !t.tipo[f.tipo]) continue;
    const i = Date.parse(`${f.fecha}T${f.hora}:00-05:00`); // NaN without a time
    if (!(i > ahora) || i > inicio) continue;
    if (i < inicio) { inicio = i; salen = []; }
    salen.push(f);
  }
  if (!salen.length) return { reposo: t.nada, aviso: "", falta: Infinity, clave: 0 };
  const uno = salen[0];
  const perros = [...new Map(salen.map((f) => [f.perroId, corto(f.perro)])).values()];
  const quienes = perros.length > 2 ? perros[0] + t.y + (perros.length - 1) + t.mas : perros.join(t.y);
  const sujeto = `${salen.every((f) => f.tipo === uno.tipo) ? t.tipo[uno.tipo] : t.varios} ${quienes} `;
  const falta = Math.ceil((inicio - ahora) / MIN);
  return { reposo: sujeto + t.cuando(diaDe(uno.fecha, inicio, ahora), uno.hora), aviso: falta <= 15 ? sujeto + t.en(falta) : "", falta, clave: inicio };
}

// The dogs that go out in a group not started yet. The group's own state counts too: "Iniciar" changes it at once,
// and without signal the dogs' rows stay as they were.
export function salidasPaseador(grupos, perros) {
  const estado = new Map(grupos.map((g) => [g.gkey, g.estado]));
  return perros.filter((p) => !p.celo && !p.contagio && estado.get(p.gkey) === "programado").map((p) => ({ ...p, perro: p.nombre }));
}

// ---- What is on screen ----
let filas = [], rol = "", leidoEn = 0, pedidoEn = 0, avisada = 0;
let pagina = null, ventana = null, reloj = 0; // the island on the home, the one in the floating window

// Fed by effects of the stores, not of a page: the floating window outlives the route. The first call brings what the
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

// The portals of the client and the business are only in Spanish, whatever a walker chose on the same device.
const idioma = () => (rol === "paseador" && globalThis.__lang === "en" ? "en" : "es");

function tic() {
  const casa = pagina && pagina.isConnected && !document.hidden ? pagina : null;
  if (!casa && !ventana) return; // nobody is looking: no work and no reads
  const ahora = Date.now(), v = islaVista(filas, ahora, idioma());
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
  for (const raiz of [casa, ventana]) if (raiz) {
    raiz.classList.toggle("dd-isla-aviso", !!aviso);
    if (raiz.children[1].textContent !== texto) raiz.children[1].textContent = texto;
  }
  if (aviso && v.clave !== avisada) {
    avisada = v.clave;
    // Screen readers hear a notice once, not every minute: the region exists before its text and is emptied after.
    const voz = (casa || ventana).children[2];
    setTimeout(() => { voz.textContent = texto; }, 1000);
    setTimeout(() => { voz.textContent = ""; }, 9000);
  }
}

function armar(raiz, cara) {
  const d = raiz.ownerDocument;
  raiz.classList.add("dd-isla");
  raiz.innerHTML = '<byte-buddy ' + cara + ' quieto></byte-buddy><p></p><p role="status" class="dd-isla-voz"></p>';
  // Custom elements are registered per window, so the floating one loads the script again.
  if (d.defaultView.customElements.get("byte-buddy") || d.querySelector(`script[src="${BYTE}"]`)) return;
  const s = d.createElement("script");
  s.src = BYTE;
  d.head.append(s);
}

function montar(el) {
  armar(el, "sin-fondo");
  pagina = el;
  if (!leidoEn) pedidoEn = Date.now(); // the first read of the page is on its way
  if (!reloj) {
    reloj = setInterval(tic, 10000);
    document.addEventListener("visibilitychange", tic);
    window.addEventListener("lang:changed", tic);
  }
  setTimeout(tic); // el is placed in the page after mount
}
if (typeof window !== "undefined") globalThis.__ddIsla = montar; // ByteIsla.js cannot import

// Computers with Chrome, Edge or a recent Firefox, and the phone app, which has a widget instead of a window. The browsers
// of phones and Safari have neither: no button there.
export function islaPuede() { return "documentPictureInPicture" in globalThis || "Capacitor" in globalThis; }

// "Mantener a la vista": needs the click that calls it. signOut (authActions.ts) closes the window.
export function islaFijar() {
  if ("Capacitor" in globalThis) { globalThis.__ddByteFijar(); return; } // telefono.ts
  if (globalThis.documentPictureInPicture.window) return; // already in view
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  globalThis.documentPictureInPicture.requestWindow({ width: 23 * rem, height: 6 * rem }).then((w) => {
    const d = w.document, raiz = d.createElement("div");
    d.title = "Byte";
    d.documentElement.lang = idioma();
    document.querySelectorAll('link[rel="stylesheet"], style').forEach((n) => d.head.append(n.cloneNode(true)));
    d.body.className = "dd-app dd-isla-ventana";
    d.body.append(raiz);
    armar(raiz, 'mode="isla" toggle="off"');
    ventana = raiz;
    w.addEventListener("pagehide", () => { if (ventana === raiz) ventana = null; });
    // Its own clock: those of the page slow down when its tab is in the background, which is when this window helps.
    w.setInterval(tic, 10000);
    tic();
  }).catch(() => globalThis.__ddUtils.toast(idioma() === "en" ? "Your browser did not open Byte's window." : "Tu navegador no abrió la ventana de Byte."));
}
