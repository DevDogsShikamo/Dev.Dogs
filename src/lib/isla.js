// Byte's island: his face and one line about the next outing on the home (ByteIsla.js), and a pill that unfolds in the
// small window that stays above the other programs (Document Picture-in-Picture). Rest = the next outing; notice =
// from 15 minutes before it until it starts. Never the "isla-abierta" of the component: it draws a simulated route.
const MIN = 60000;
const BYTE = "/manual/byte-buddy-face.js";

// Only these services are outings (a product or a plan's monthly charge is not). varios = different ones at the same time.
const TXT = {
  es: {
    tipo: { paseo: "El paseo de", guarderia: "La guardería de", bano: "El baño de", corte: "El corte de garras de", adiestramiento: "El adiestramiento de", veterinaria: "La cita veterinaria de" },
    varios: "La salida de", y: " y ", mas: "\u00a0más", // a number never ends a line
    en: (min) => `en ${min}\u00a0min`,
    cuando: (dia, hora) => `${dia} a las ${hora}`,
    es: "es ", dias: ["hoy", "mañana"], el: "el ", local: "es-CO",
    nada: "Todo tranquilo por ahora.", // true also with a booking that has no time, which the page does count
    abrir: "Abrir DevDogs", quitar: "Quitar de la vista",
  },
  // Only the walker has it.
  en: {
    tipo: { paseo: "The walk with", guarderia: "Daycare for", bano: "The bath for", corte: "The nail trim for", adiestramiento: "Training with", veterinaria: "The vet visit for" },
    varios: "The outing with", y: " and ", mas: "\u00a0more",
    en: (min) => `in ${min}\u00a0min`,
    cuando: (dia, hora) => `${dia} at ${hora}`,
    es: "is ", dias: ["today", "tomorrow"], el: "on ", local: "en-US",
    nada: "All quiet for now.",
    abrir: "Open DevDogs", quitar: "Remove from view",
  },
};

// Outing times are Colombian local time (UTC-5 all year), whatever the time zone of the device.
export const fechaCo = (ms) => new Date(ms - 300 * MIN).toISOString().slice(0, 10);

// "hoy" or "mañana"; undefined for any other day.
const cerca = (fecha, ahora, lang) => TXT[lang].dias[[0, 1440].findIndex((m) => fecha === fechaCo(ahora + m * MIN))];
const escrita = (fecha, lang, forma) => new Intl.DateTimeFormat(TXT[lang].local, { timeZone: "America/Bogota", day: "numeric", ...forma }).format(new Date(fecha + "T12:00:00-05:00")).replace(/,|\./g, "");
const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// The day of an outing in a short label: "Hoy", "Mañana", "Lun 4 ene"; with its year when it is of a past year.
export function diaCorto(fecha, ahora = Date.now(), lang = "es") {
  if (!fecha) return "";
  const year = fecha.slice(0, 4) < fechaCo(ahora).slice(0, 4) ? "numeric" : undefined;
  return mayuscula(cerca(fecha, ahora, lang) || escrita(fecha, lang, { weekday: "short", month: "short", year }).replace(/ de /g, " "));
}

// A name is typed by a user: cut, so that the countdown never leaves the island.
function corto(nombre) {
  const letras = [...nombre.trim()];
  return letras.length > 24 ? letras.slice(0, 23).join("") + "…" : letras.join("");
}

// What the island says at `ahora` (ms). filas = [{ fecha, hora, tipo, estado, perro, perroId, mensual }]. falta = minutes
// to the start, clave = its instant (0 without outing), aviso = "" out of the last 15 minutes. corto = when, without
// naming anybody (the closed pill), cuenta = the same in the last 15 minutes; luego = the three outings after it (the open one).
export function islaVista(filas, ahora, lang) {
  const t = TXT[lang], porHora = new Map();
  for (const f of filas) {
    if (f.estado !== "programado" || f.mensual || !t.tipo[f.tipo]) continue;
    const i = Date.parse(`${f.fecha}T${f.hora}:00-05:00`); // NaN without a time
    if (i > ahora) porHora.set(i, [...(porHora.get(i) || []), f]);
  }
  if (!porHora.size) return { reposo: t.nada, aviso: "", falta: Infinity, clave: 0, corto: "", cuenta: "", luego: [] };
  const [[inicio, salen], ...resto] = [...porHora].sort((a, b) => a[0] - b[0]);
  const quienes = (fs) => {
    const perros = [...new Map(fs.map((f) => [f.perroId, corto(f.perro)])).values()];
    return perros.length > 2 ? perros[0] + t.y + (perros.length - 1) + t.mas : perros.join(t.y);
  };
  const cuando = (f) => `${diaCorto(f.fecha, ahora, lang)}\u00a0${f.hora}`;
  const uno = salen[0], falta = Math.ceil((inicio - ahora) / MIN), pronto = falta <= 15;
  const sujeto = `${salen.every((f) => f.tipo === uno.tipo) ? t.tipo[uno.tipo] : t.varios} ${quienes(salen)} ${t.es}`;
  const dia = cerca(uno.fecha, ahora, lang) || t.el + escrita(uno.fecha, lang, { weekday: "long", month: "long" });
  return {
    reposo: sujeto + t.cuando(dia, uno.hora), aviso: pronto ? sujeto + t.en(falta) : "", falta, clave: inicio,
    corto: cuando(uno), cuenta: pronto ? mayuscula(t.en(falta)) : "", luego: resto.slice(0, 3).map(([, fs]) => cuando(fs[0]) + " " + quienes(fs)),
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
    poner(raiz.querySelector(".dd-isla-texto"), texto);
  }
  if (ventana) {
    const corto = (aviso && v.cuenta) || v.corto, pildora = ventana.querySelector(".dd-isla-pildora");
    poner(pildora.lastChild, corto);
    pildora.setAttribute("aria-label", corto ? "Byte: " + corto : "Byte");
    ventana.querySelectorAll("li").forEach((li, i) => poner(li, v.luego[i] || ""));
  }
  if (aviso && v.clave !== avisada) {
    avisada = v.clave;
    // Screen readers hear a notice once, not every minute: the region exists before its text and is emptied after.
    const voz = (casa || ventana).querySelector(".dd-isla-voz");
    setTimeout(() => { voz.textContent = texto; }, 1000);
    setTimeout(() => { voz.textContent = ""; }, 9000);
  }
}

function poner(el, texto) { if (el.textContent !== texto) el.textContent = texto; }

function armar(raiz, html) {
  const d = raiz.ownerDocument;
  raiz.classList.add("dd-isla");
  raiz.innerHTML = html + '<p role="status" class="dd-isla-voz"></p>';
  // Custom elements are registered per window, so the floating one loads the script again.
  if (d.defaultView.customElements.get("byte-buddy") || d.querySelector(`script[src="${BYTE}"]`)) return;
  const s = d.createElement("script");
  s.src = BYTE;
  d.head.append(s);
}

function montar(el) {
  armar(el, '<byte-buddy mode="isla" toggle="off" quieto></byte-buddy><p class="dd-isla-texto"></p>');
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

// The pill and the card it unfolds into. In the Windows app the window has no frame, and its page may ask Windows nothing:
// the program reads the title of this window, and only this one (src-tauri/src/main.rs).
function armarVentana(raiz, w, rem) {
  const t = TXT[idioma()], d = w.document, sinMarco = "isTauri" in globalThis;
  armar(raiz, '<button type="button" class="dd-isla-pildora" aria-expanded="false"><byte-buddy mode="isla" toggle="off" quieto></byte-buddy><span></span></button>'
    + `<button type="button" class="dd-cat-add dd-isla-abrir" aria-label="${t.abrir}" title="${t.abrir}">${FLECHA}</button><div class="dd-isla-info"><p class="dd-isla-texto"></p><ul><li></li><li></li><li></li></ul></div>`
    + (sinMarco ? `<button type="button" class="dd-isla-quitar" aria-label="${t.quitar}" title="${t.quitar}">×</button>` : ""));
  const pildora = raiz.firstChild;
  const reposo = () => { d.title = sinMarco && raiz.classList.contains("dd-isla-abierta") ? "Byte abierta" : "Byte"; };
  const pide = (que) => { d.title = que; w.setTimeout(reposo, 300); };
  reposo();
  pildora.onclick = () => {
    const abierta = raiz.classList.toggle("dd-isla-abierta");
    pildora.setAttribute("aria-expanded", String(abierta));
    if (sinMarco) reposo();
    else w.resizeTo(MEDIDA[+abierta][0] * rem + w.outerWidth - w.innerWidth, MEDIDA[+abierta][1] * rem + w.outerHeight - w.innerHeight);
  };
  raiz.querySelector(".dd-isla-abrir").onclick = () => { if (sinMarco) pide("Byte app"); else window.focus(); };
  if (!sinMarco) return;
  d.body.classList.add("dd-isla-suelta");
  raiz.querySelector(".dd-isla-quitar").onclick = () => { d.title = "Byte fuera"; };
  let x, y; // a drag starts past the shake of a click
  raiz.onpointerdown = (e) => { x = e.screenX; y = e.screenY; };
  raiz.onpointermove = (e) => { if (e.buttons === 1 && Math.hypot(e.screenX - x, e.screenY - y) > 4) { x = NaN; pide("Byte mover"); } };
}
// lucide:arrow-right; an Icon only exists in a .muten.
const FLECHA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';
const MEDIDA = [[16, 4.5], [23, 12]]; // rem, closed and open: the same as main.rs

// "Mantener a la vista": needs the click that calls it. signOut (authActions.ts) closes the window.
export function islaFijar() {
  if ("Capacitor" in globalThis) { globalThis.__ddByteFijar(); return; } // telefono.ts
  if (globalThis.documentPictureInPicture.window) return; // already in view
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  globalThis.documentPictureInPicture.requestWindow({ width: MEDIDA[0][0] * rem, height: MEDIDA[0][1] * rem }).then((w) => {
    const d = w.document, raiz = d.createElement("div");
    d.documentElement.lang = idioma();
    document.querySelectorAll('link[rel="stylesheet"], style').forEach((n) => d.head.append(n.cloneNode(true)));
    d.body.className = "dd-app dd-isla-ventana";
    d.body.append(raiz);
    armarVentana(raiz, w, rem);
    ventana = raiz;
    w.addEventListener("pagehide", () => { if (ventana === raiz) ventana = null; });
    // Its own clock: those of the page slow down when its tab is in the background, which is when this window helps.
    w.setInterval(tic, 10000);
    tic();
  }).catch(() => globalThis.__ddUtils.toast(idioma() === "en" ? "Your browser did not open Byte's window." : "Tu navegador no abrió la ventana de Byte."));
}
