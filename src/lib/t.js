// Every text a person reads goes through tx(), by its Spanish words (docs/sdd/TASK-050.md). /boot.js chose the language and
// loaded its file (public/idiomas) before the page; without it, a text stays in Spanish.
const LOCAL = { es: "es-CO", en: "en-US", pt: "pt-BR", fr: "fr-FR" };
export const IDIOMAS = [{ id: "es", nombre: "Español" }, { id: "en", nombre: "English" }, { id: "pt", nombre: "Português" }, { id: "fr", nombre: "Français" }];

const textos = globalThis.__ddTextos || {};
export const lang = globalThis.__ddTextos ? globalThis.__ddIdioma : "es";
export const local = LOCAL[lang];
if (typeof document !== "undefined" && document.documentElement) document.documentElement.lang = lang;

// %1, %2… = the data, put as it is: it is never looked up nor filled again.
export function tx(clave, ...datos) {
  const texto = textos[clave];
  return (typeof texto === "string" ? texto : clave).replace(/%(\d)/g, (_, n) => String(datos[n - 1] ?? ""));
}

export const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// 1 January 2024 was a Monday.
const serie = (n, forma, dia) => Array.from({ length: n }, (_, i) => new Intl.DateTimeFormat(local, forma).format(new Date(2024, dia ? 0 : i, dia ? i + 1 : 1)).replace(".", ""));
export const DIAS = serie(7, { weekday: "long" }, true).map(mayuscula);
export const DIASC = serie(7, { weekday: "short" }, true).map(mayuscula);
export const MESES = serie(12, { month: "long" }).map(mayuscula);

// A date in words, without the commas and points of each language; corta: "Martes 15 sep", "Tuesday Sep 15".
export const escrita = (fecha, forma) => { const s = new Intl.DateTimeFormat(local, forma).format(fecha).replace(/[,.]/g, ""); return lang === "es" ? s.replace(/\bsept\b/, "sep") : s; };
export const corta = (fecha, forma) => mayuscula(escrita(fecha, forma).replace(/ de /g, " "));
// "Nala, Coco y Oreo".
export const lista = (l) => new Intl.ListFormat(local, { type: "conjunction" }).format(l);
