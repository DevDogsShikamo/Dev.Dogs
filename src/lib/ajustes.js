// "Idioma y letra" (docs/sdd/TASK-050.md, TASK-052.md): what the person chooses is of the device and not of the session, so it stays in
// the real storage also when the session is of one tab, under names that signing out does not delete. public/boot.js reads it.
import { lang } from "./t.js";
import "./lector.js";
import { irA, seccionAbierta } from "./teclado.js";

const cajon = () => window.__ddLocal || localStorage;
const VUELTA = "dd_vuelta"; // the section to open after loading again

export const idiomaPuesto = () => lang;
export const letraPuesta = () => document.documentElement.dataset.letra || "normal";

// First its texts (docs/sdd/TASK-054.md) and then the page is loaded again: no text can stay in the other language.
let saliendo = false; // a second touch while they come
export function ponerIdioma(id) {
  if (id === lang || saliendo) return;
  saliendo = true;
  (id === "es" ? Promise.resolve() : window.__ddTraer(id)).then(() => {
    cajon().setItem("dd_idioma", id);
    sessionStorage.setItem(VUELTA, seccionAbierta());
    location.reload();
  }).catch(() => {
    saliendo = false;
    document.querySelector(".dd-ajustes")?.dispatchEvent(new Event("sintextos"));
  });
}
export function ponerLetra(cual) {
  cajon().setItem("dd_letra", cual);
  document.documentElement.dataset.letra = cual;
}

if (typeof document !== "undefined") {
  const cual = sessionStorage.getItem(VUELTA);
  sessionStorage.removeItem(VUELTA);
  if (cual > 0) { // the first one opens by itself, and -1 is a page without a menu
    const espera = setInterval(() => { if (seccionAbierta() >= 0) { clearInterval(espera); irA(cual); } }, 50);
    setTimeout(() => clearInterval(espera), 10000);
  }
}
