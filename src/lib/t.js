// Every text a person reads goes through tx(), by its Spanish words (docs/sdd/TASK-050.md). /boot.js chose the language and
// loaded its file (public/idiomas) before the page; without it, a text stays in Spanish.
const LOCAL = { es: "es-CO", en: "en-US", pt: "pt-BR", fr: "fr-FR" };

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
const limpia = (s) => { const t = s.replace(/[,.]/g, ""); return lang === "es" ? t.replace(/\bsept\b/g, "sep") : t; };
export const escrita = (fecha, forma) => limpia(new Intl.DateTimeFormat(local, forma).format(fecha));
export const corta = (fecha, forma) => mayuscula(escrita(fecha, forma).replace(/ de /g, " "));
// Two days in one line: "14–20 sep 2026", "Sep 14 – 20 2026". Some versions of Spanish join them with "a" or "al".
export const rango = (a, b) => mayuscula(limpia(new Intl.DateTimeFormat(local, { day: "numeric", month: "short", year: "numeric" }).formatRange(a, b)).replace(/ de /g, " ").replace(/ (al?) /, (_, de) => (de === "a" ? "–" : " – ")));
// The day of an instant, in Colombia: "15 sep 2026".
export const fechaDe = (cuando) => corta(new Date(cuando), { day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota" });
// "Nala, Coco y Oreo".
export const lista = (l) => new Intl.ListFormat(local, { type: "conjunction" }).format(l);
