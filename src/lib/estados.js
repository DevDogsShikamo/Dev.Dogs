// Spanish label for a state code stored in the DB (prestaciones and resenas check constraints).
// The raw code stays in the data and in CSS classes; only what the user reads goes through here.
const LABELS = {
  programado: "Programado",
  recibido: "Recibido",
  en_curso: "En curso",
  finalizado: "Finalizado",
  no_asistio: "No asistió",
  cancelado: "Cancelado",
  pendiente: "Pendiente",
  aprobada: "Aprobada",
  rechazada: "Rechazada",
};

export function estadoLabel(code) {
  return LABELS[code] || code || "";
}

// Size and temperament of a dog: the DB stores them without accents or capitals (check constraints of perros).
const RASGOS = {
  pequeno: "Pequeño",
  mediano: "Mediano",
  grande: "Grande",
  tranquilo: "Tranquilo",
  energico: "Enérgico",
  reactivo: "Reactivo",
  sociable: "Sociable",
  jalador: "Jalador",
};

export function rasgoLabel(code) {
  return RASGOS[code] || code || "";
}

// Why a dog did not go out: the app stores a code; the WhatsApp bot, the walker's own words, which are shown as they are.
const MOTIVOS = { ausente: "no estaba", cancelo: "canceló" };

export function motivoLabel(code) {
  return MOTIVOS[code] || code || "";
}

// The word that goes with a count: "1 perro", "2 perros".
export function plural(n, uno, varios) {
  return n === 1 ? uno : varios;
}
