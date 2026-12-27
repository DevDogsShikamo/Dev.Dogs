// The notice of the phone app for each outing, 15 minutes before, with the app closed (telefono.ts schedules them).
// Only the dog's name and the hour: it shows on a locked screen.
import { islaVista } from "./isla.js";
const MIN = 60000;
const TOPE = 60; // an iPhone keeps 64 at most

// filas as in islaVista. Sorted by hour, one per hour, only the ones still ahead. The text says the hour and not
// "in 15 min": Android may deliver it a few minutes late.
export function avisosDe(filas, ahora, lang) {
  const porInicio = new Map();
  for (const f of filas) {
    const inicio = Date.parse(`${f.fecha}T${f.hora}:00-05:00`); // NaN without a time
    if (inicio - 15 * MIN > ahora) porInicio.set(inicio, [...(porInicio.get(inicio) || []), f]);
  }
  return [...porInicio].sort((a, b) => a[0] - b[0]).flatMap(([inicio, juntas]) => {
    const at = new Date(inicio - 15 * MIN), v = islaVista(juntas, +at, lang);
    return v.clave ? [{ id: inicio / MIN, at, body: v.reposo }] : [];
  }).slice(0, TOPE);
}
