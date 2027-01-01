// The bar at the top of the desktop program (shell of app.muten, docs/sdd/TASK-045.md): the steps back and forward, the three
// buttons of the window, and whether Byte is on the screen (docs/sdd/TASK-046.md). On the web and on the phone nothing here runs.
import { tx } from "./t.js";

const programa = typeof window !== "undefined" && !!window.isTauri;
const nav = programa && window.navigation;
const indice = () => nav.currentEntry.index;
// The steps of one person in this window: `base` is the first, `ultimo` the last ahead, `visita` marks them.
let quien = "", visita = "", base = 0, ultimo = 0;
let portal = null;

export const enPrograma = () => programa;
export const enMac = () => programa && /Mac/.test(navigator.platform);
export const hayAntes = () => !nav || indice() > base;
export const hayDespues = () => !nav || indice() < ultimo;
export const enPortal = () => portal?.ruta === location.pathname;
export const llena = () => innerWidth >= screen.availWidth && innerHeight >= screen.availHeight;
export const irAntes = () => history.back();
export const irDespues = () => history.forward();

// The page has no command of the program: it says the order in its title, and the program obeys these (src-tauri/src/main.rs).
export function ventana(orden) {
  const antes = document.title, dicho = "DevDogs: " + orden;
  // A button pressed while the page says the choice of Byte, as when it opens, goes after it; a second press of a button is not another order.
  if (antes.startsWith("DevDogs: byte ") && !orden.startsWith("byte ")) return void setTimeout(ventana, 100, orden);
  if (antes.startsWith("DevDogs: ")) return;
  document.title = dicho;
  setTimeout(() => { if (document.title === dicho) document.title = antes; }, 100);
}

// Byte's island: "vista" or "no", which is how it starts. It is of the computer and not of the session: kept in the real
// storage also when the session is of one tab (public/boot.js), under a name that signing out does not delete.
const cajon = () => window.__ddLocal || localStorage;
export const byteComo = () => cajon().getItem("dd_byte") === "vista" ? "vista" : "no";
export function elegirByte(como) {
  cajon().setItem("dd_byte", como);
  decirByte();
  avisar();
}
// With the words of the menu of the program, in its order (crear_icono in main.rs), so that they are in the language of the app.
const orden = () => ["byte " + byteComo(), tx("Abrir DevDogs"), tx("Byte a la vista"), tx("No mostrar a Byte"), tx("Salir")].join("|");
// Said again while something else is in the title (another order, a page that opens) or the choice has changed.
function decirByte() {
  const dicha = orden();
  ventana(dicha);
  setTimeout(() => { if (document.title !== "DevDogs: " + dicha || dicha !== orden()) decirByte(); }, 60);
}

const avisar = () => document.querySelector(".dd-barra")?.dispatchEvent(new Event("barra"));

function cambio(e) {
  const uid = globalThis.__ddUid?.() || "";
  if (nav && (uid !== quien || !visita)) base = ultimo = indice();
  else if (e?.navigationType === "push") ultimo = indice();
  if (uid !== quien || !visita) visita = crypto.randomUUID(); // what another person visited is not opened
  quien = uid;
  setTimeout(avisar);
}

// components/Historial.js, in each portal: its sections are not addresses, so each one is left in the history of the window.
function pasos(el, { seccion }, on) {
  portal = { el, on, ruta: location.pathname };
  const paso = history.state;
  if (paso?.seccion && paso.visita === visita) setTimeout(() => on.ir(paso.seccion)); // back from the manual
  else history.replaceState({ seccion, visita }, "");
  setTimeout(avisar);
  return (ahora) => {
    if (ahora.seccion === seccion) return;
    seccion = ahora.seccion;
    if (history.state?.seccion !== seccion) history.pushState({ seccion, visita }, "");
  };
}

if (programa) {
  globalThis.__ddPasos = pasos;
  globalThis.__ddByte = elegirByte; // the menus of the program
  // The app starts after the page has loaded when the texts of its language take longer (public/boot.js).
  if (document.readyState === "complete") decirByte(); else window.addEventListener("load", decirByte);
  // Before Muten hears it, which would draw the whole portal again.
  window.addEventListener("popstate", (e) => {
    if (!enPortal() || !portal.el.isConnected || !e.state?.seccion || e.state.visita !== visita) return;
    e.stopImmediatePropagation();
    portal.on.ir(e.state.seccion);
  }, true);
  if (nav) nav.addEventListener("currententrychange", cambio);
  else setInterval(cambio, 500); // a Mac before Safari 26.2: its arrows are never grey
  window.addEventListener("resize", avisar);
  // The page moves in its own box, under the bar. Muten takes the window to the top when the address changes.
  window.scrollTo = (...a) => document.querySelector(".dd-lienzo")?.scrollTo(...a);
  cambio();
}
