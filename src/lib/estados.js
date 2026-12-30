import { DIASC, tx } from "./t.js";

// The label for a state code stored in the DB (prestaciones and resenas check constraints).
// The raw code stays in the data and in CSS classes; only what the user reads goes through here.
const LABELS = {
  programado: tx("Programado"),
  recibido: tx("Recibido"),
  en_curso: tx("En curso"),
  finalizado: tx("Finalizado"),
  no_asistio: tx("No asistió"),
  cancelado: tx("Cancelado"),
  pendiente: tx("Pendiente"),
  aprobada: tx("Aprobada"),
  rechazada: tx("Rechazada"),
};

export function estadoLabel(code) {
  return LABELS[code] || code || "";
}

// Size and temperament of a dog: the DB stores them without accents or capitals (check constraints of perros).
const RASGOS = {
  pequeno: tx("Pequeño"),
  mediano: tx("Mediano"),
  grande: tx("Grande"),
  tranquilo: tx("Tranquilo"),
  energico: tx("Enérgico"),
  reactivo: tx("Reactivo"),
  sociable: tx("Sociable"),
  jalador: tx("Jalador"),
};

export function rasgoLabel(code) {
  return RASGOS[code] || code || "";
}

// How a dog gets along with others.
const SOCIABILIDAD = { excelente: tx("Excelente con otros"), bueno: tx("Bueno con otros"), cuidado: tx("Con cuidado"), selectivo: tx("Selectivo") };

export function sociabilidadLabel(code) {
  return SOCIABILIDAD[code] || code || "";
}

// Why a dog did not go out: the app stores a code; the WhatsApp bot, the walker's own words, which are shown as they are.
const MOTIVOS = { ausente: tx("no estaba"), cancelo: tx("canceló") };

export function motivoLabel(code) {
  return MOTIVOS[code] || code || "";
}

// The word that goes with a count: "1 perro", "2 perros".
export function plural(n, uno, varios) {
  return n === 1 ? uno : varios;
}

// The weekdays of a dog in an outing, Monday first: one yes or no each.
export const diasTexto = (...on) => {
  const n = on.filter(Boolean).length;
  if (n === 7) return tx("Todos los días");
  if (n === 5 && !on[5] && !on[6]) return tx("Lunes a viernes");
  return DIASC.filter((_, i) => on[i]).join(", ");
};
