import { tx } from "./t.js";

// Etiqueta legible del tipo de servicio (la lista muestra el tipo crudo si no).
const LABELS: Record<string, string> = {
  paseo: tx("Paseo"),
  guarderia: tx("Guardería"),
  bano: tx("Baño"),
  corte: tx("Corte de garras"),
  adiestramiento: tx("Adiestramiento"),
  veterinaria: tx("Veterinaria"),
  comida: tx("Comida"),
  accesorio: tx("Snack/Accesorio"),
};

export function tipoLabel(tipo: string): string {
  return LABELS[tipo] || tipo || "";
}
