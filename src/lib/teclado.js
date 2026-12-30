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
export const volver = () => requestAnimationFrame(() => antes?.focus());

function escape(e) {
  const capa = encima();
  const x = capa?.querySelector(".dd-cal-scrimbg, .pm-x, .dd-cal-sheet-x"); // none = seen only once: the invitation code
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
  if (e.ctrlKey || e.metaKey) return e.key.toLowerCase() === "k" && !e.altKey && !e.shiftKey ? preguntar(e) : undefined;
  const caja = e.target.closest(".dd-saltar");
  if (caja) return enLaCaja(e, caja, paso);
  if (!e.altKey || !paso || encima() || e.target.closest("input, textarea, select")) return;
  const todas = secciones(), aqui = todas.findIndex((b) => b.matches(".dd-on")), otra = todas[aqui + paso];
  if (aqui < 0 || !otra) return;
  e.preventDefault();
  otra.click();
}

if (typeof document !== "undefined") {
  window.addEventListener("keydown", tecla);
  document.addEventListener("pointerover", (e) => {
    const b = e.target.closest?.("button[aria-label], a[aria-label]");
    if (b && !b.textContent.trim()) b.title = b.getAttribute("aria-label");
  });
}
