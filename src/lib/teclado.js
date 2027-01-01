// The keys of the app, on every page (docs/sdd/TASK-044.md): Escape closes what is on top, Ctrl+K asks where to go
// (parts/saltar.muten) and Alt+up/down goes to the next section. They press the buttons that are on screen: nothing here
// knows a section or a role, so nothing opens that the menu does not show.
const secciones = () => [...document.querySelectorAll(".dd-side .dd-lnk")];
const altura = (capa) => Number(getComputedStyle(capa).zIndex) || 0;
const encima = () => [...document.querySelectorAll(".dd-cal-scrim, .pm-overlay")].filter((c) => !c.matches(".ui-quieta")) // samples of the catalogue
  .sort((a, b) => altura(a) - altura(b)).pop();
const plano = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
let antes = null;

export const coinciden = (lista, q) => lista.filter((s) => plano(s.nombre).includes(plano(q)));
export const irA = (id) => secciones()[id]?.click();
export const seccionAbierta = () => secciones().findIndex((b) => b.matches(".dd-on")); // -1 = none
export const volver = () => requestAnimationFrame(() => antes?.focus());

// The detail of a list covers the page of a phone (docs/sdd/TASK-047.md): it takes the focus, and Escape and the phone's
// Back close it. Closed, the focus goes back to its row. On the computer it is one more column and none of this runs.
const detalle = () => [...document.querySelectorAll(".dd-detalle.abierta")].find((d) => getComputedStyle(d).position === "fixed");
const cierre = (capa) => capa.querySelector(".dd-cal-scrimbg, .pm-x, .dd-cal-sheet-x"); // none = seen only once: the invitation code
let fila = null, paso = false, callado = false; // paso: the detail left a step in the history; callado: this Back is ours

function tocar(e) {
  const tocada = e.target.closest?.(".dd-fila:not(.dd-detalle .dd-fila), .dd-tab-sal, .dd-abre, .dd-alert-dog, .dd-rel-open, .dd-cal-ev");
  requestAnimationFrame(() => {
    if (tocada) document.querySelector(".dd-zonas > .dd-detalle")?.scrollTo(0, 0);
    const x = detalle()?.querySelector(".dd-det-x");
    if (x && tocada) {
      fila = tocada;
      x.focus({ preventScroll: true });
      if (!paso && !window.isTauri) { history.pushState({ detalle: 1 }, ""); paso = true; }
    } else if (!x && fila) {
      (fila.isConnected ? fila : document.querySelector(".dd-fila.on"))?.focus(); // it was opened from another section or dog
      fila = null;
      if (paso && history.state?.detalle) { callado = true; history.back(); }
    }
  });
}

// A window takes the focus when it opens and gives it back to the button that opened it (docs/sdd/TASK-048.md).
let abridor = null;
function ventana(e) {
  const boton = e.target.closest?.("button, a");
  requestAnimationFrame(() => {
    const caja = encima()?.querySelector('[role="dialog"]');
    if (caja && !caja.contains(document.activeElement)) {
      abridor ??= boton;
      caja.tabIndex = -1;
      caja.focus({ preventScroll: true });
    } else if (!caja && abridor) {
      if (abridor.isConnected && document.activeElement === document.body) abridor.focus({ preventScroll: true });
      abridor = null;
    }
  });
}

// Tab goes round inside the window: what is behind cannot be used.
function vuelta(e) {
  const capa = encima();
  if (!capa) return;
  const paradas = [...capa.querySelectorAll("button, input, select, textarea, a[href]")].filter((x) => !x.disabled && x.checkVisibility());
  const borde = paradas.at(e.shiftKey ? 0 : -1), otro = paradas.at(e.shiftKey ? -1 : 0);
  if (!otro || (capa.contains(document.activeElement) && document.activeElement !== borde && !(e.shiftKey && document.activeElement.matches('[role="dialog"]')))) return;
  e.preventDefault();
  otro.focus();
}

function atras(e) {
  if (!paso || history.state?.detalle) return; // back at the step from another page: Muten draws the portal
  e.stopImmediatePropagation(); // Muten would draw the whole portal again
  paso = false;
  if (callado) { callado = false; return; }
  if (!detalle()) return history.back(); // its row left the list: this Back is for the page
  const capa = encima();
  if (!capa) return detalle().querySelector(".dd-det-x").click();
  history.pushState({ detalle: 1 }, "");
  paso = true;
  cierre(capa)?.click();
}

function escape(e) {
  const capa = encima();
  const abierto = !capa && (detalle() ?? document.querySelector(".dd-agenda > .dd-detalle")); // the event of the agenda closes on the computer too
  if (abierto) { e.preventDefault(); return abierto.querySelector(".dd-det-x").click(); }
  const x = capa && cierre(capa);
  if (!x) return;
  e.preventDefault(); // a search field would empty itself
  const campo = e.target.closest("input:not([type=checkbox], [type=radio]), textarea, select");
  if (campo?.value && !campo.closest(".dd-saltar")) campo.blur();
  else x.click();
}

function preguntar(e) {
  const capa = encima(), hay = secciones();
  if (!hay.length || !globalThis.__ddSaltar) return;
  e.preventDefault(); // the browser's own search
  if (capa) return capa.querySelector(".dd-saltar .dd-cal-sheet-x")?.click();
  antes = document.activeElement;
  globalThis.__ddSaltar(hay.map((b, i) => ({ id: String(i), nombre: b.textContent.trim() })));
  requestAnimationFrame(() => document.querySelector(".dd-saltar input")?.focus());
}

function enLaCaja(e, caja, paso) {
  const paradas = [...caja.querySelectorAll("input, .dd-pf-opt")];
  if (paso) paradas.at((paradas.indexOf(document.activeElement) + paso) % paradas.length).focus();
  else if (e.key === "Enter" && e.target === paradas[0]) paradas[1]?.click();
  else {
    if (e.key.length === 1 && e.key !== " ") paradas[0].focus(); // goes on writing from the list
    return;
  }
  e.preventDefault();
}

function tecla(e) {
  if (e.defaultPrevented || e.isComposing) return;
  const paso = { ArrowUp: -1, ArrowDown: 1 }[e.key];
  if (e.key === "Escape") return escape(e);
  if (e.key === "Tab") return vuelta(e);
  if (e.ctrlKey || e.metaKey) return e.key.toLowerCase() === "k" && !e.altKey && !e.shiftKey ? preguntar(e) : undefined;
  const caja = e.target.closest(".dd-saltar");
  if (caja) return enLaCaja(e, caja, paso);
  if (!e.altKey || !paso || encima() || e.target.closest("input, textarea, select")) return;
  const aqui = seccionAbierta(), otra = secciones()[aqui + paso];
  if (aqui < 0 || !otra) return;
  e.preventDefault();
  otra.click();
}

if (typeof document !== "undefined") {
  window.addEventListener("keydown", tecla);
  document.addEventListener("click", tocar);
  document.addEventListener("click", ventana);
  window.addEventListener("popstate", atras, true);
  document.addEventListener("pointerover", (e) => {
    const b = e.target.closest?.("button[aria-label], a[aria-label]");
    if (b && !b.textContent.trim()) b.title = b.getAttribute("aria-label");
  });
}
