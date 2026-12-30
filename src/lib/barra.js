// The bar at the top of the desktop program (shell of app.muten, docs/sdd/TASK-045.md): the steps back and forward, and the
// three buttons of the window. On the web and on the phone nothing here runs.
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

// The page has no command of the program: it says the order in its title, and the program obeys these three (src-tauri/src/main.rs).
export function ventana(orden) {
  const antes = document.title, dicho = "DevDogs: " + orden;
  if (antes.startsWith("DevDogs: ")) return;
  document.title = dicho;
  setTimeout(() => { if (document.title === dicho) document.title = antes; }, 100);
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
