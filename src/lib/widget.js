// What Byte's widget shows on the phone's home screen (docs/sdd/TASK-041.md). It is painted with the app closed, so the
// page leaves it the frames of the coming days; the native part (nativo/android) only picks one.
import { fechaCo, islaVista } from "./isla.js";
const MIN = 60000, DIA = 1440 * MIN;

const NUEVO = { es: "Abre DevDogs y te cuento qué hay de nuevo.", en: "Open DevDogs and I'll tell you what's new." };

// filas as in islaVista, read for today and the next `dias` days. Each frame holds from `desde` (ms) until the next one.
export function cuadrosDe(filas, ahora, lang, dias) {
  const hoy = fechaCo(ahora), cero = Date.parse(hoy + "T00:00:00-05:00"), fin = cero + dias * DIA;
  const cortes = new Set([ahora, fin]);
  for (let d = cero; d < fin; d += DIA) for (const hora of [0, 6, 22]) cortes.add(d + hora * 60 * MIN);
  for (const f of filas) {
    const inicio = Date.parse(`${f.fecha}T${f.hora}:00-05:00`); // NaN without a time: the filter drops it
    cortes.add(inicio - 15 * MIN).add(inicio);
  }
  return [...cortes].filter((t) => t >= ahora && t <= fin).sort((a, b) => a - b).map((desde) => {
    const v = islaVista(filas, desde, lang), hora = new Date(desde - 300 * MIN).getUTCHours();
    // "Nothing ahead" is only known for the day it was read.
    const sabe = desde < fin && (v.clave || fechaCo(desde) === hoy);
    const cara = v.aviso ? "aviso" : hora < 6 || hora >= 22 ? "dormido" : "tranquilo";
    return { desde, cara, ...(sabe ? { texto: v.reposo, corto: v.corto, luego: v.luego } : { texto: NUEVO[lang], corto: "", luego: [] }) };
  }).filter((c, i, todos) => !i || JSON.stringify({ ...c, desde: 0 }) !== JSON.stringify({ ...todos[i - 1], desde: 0 }));
}
