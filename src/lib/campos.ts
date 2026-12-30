import { rasgoLabel } from "./estados.js";
import { dict } from "./i18n";
import { tipoLabel } from "./svc";

// Muten's SearchField always renders type="search" with no autocomplete, so phones show the plain keyboard and
// password managers skip the account fields. This gives each account field (matched by the aria-label the pages
// set to its visible label) the input type and autocomplete token the browser expects.
// `dep` is the page state that mounts more fields (a step, a mode); passing it re-runs this when they appear.
const CAMPOS: Record<string, [type: string, autocomplete: string]> = {
  "Correo": ["email", "email"],
  "Tu correo": ["email", "email"],
  "Nuevo correo": ["email", "email"],
  "Tu nombre": ["", "name"],
  "Nombre": ["", "name"],
  "Tu teléfono": ["tel", "tel"],
  "Tu teléfono (opcional)": ["tel", "tel"],
  "Teléfono": ["tel", "tel"],
  "Número de documento": ["", "off"],
  "Contraseña actual": ["", "current-password"],
  "Nueva contraseña": ["", "new-password"],
  "Confirmar contraseña": ["", "new-password"],
};

export function ajustarCampos(dep: string | number | boolean, claveNueva: boolean): void {
  void dep;
  requestAnimationFrame(() => {
    document.querySelectorAll<HTMLInputElement>("input[aria-label]").forEach((el) => {
      const label = el.getAttribute("aria-label") || "";
      // "Contraseña" alone is the sign-in field on /login and the new account's password on signup and /unirse.
      const campo = label === "Contraseña" ? ["", claveNueva ? "new-password" : "current-password"] : CAMPOS[label];
      if (!campo) return;
      if (campo[0]) el.type = campo[0];
      el.autocomplete = campo[1] as AutoFill;
    });
  });
}

// The second click of a double one: it must not press the button that took the place of the first (Iniciar, then Finalizar).
export const dobleToque = (): boolean => ((window.event as UIEvent | undefined)?.detail ?? 0) > 1;

// A phone would open its keyboard over the page.
export const conRaton = (): boolean => matchMedia("(pointer: fine)").matches;

export function enfocar(rotulo: string, si: boolean): void {
  if (si) requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`input[aria-label="${rotulo}"]`)?.focus());
}

// Muten's `Form` names each field after the entity field (no accents), lists the enum codes as they are stored and
// reports a missing value in English. This puts the words a person reads; what the form saves does not change.
// `dep` is the state that opens the form.
const ROTULOS: Record<string, string> = {
  tamano: "Tamaño",
  celo: "En celo",
  contagio: "Enfermedad contagiosa",
  certificado: "Fecha del certificado de salud",
  tips: "Notas",
  duracion: "Duración (minutos)",
  precio: "Precio (COP)",
  modelo: "Cómo se cobra",
};
const OPCIONES: Record<string, (codigo: string) => string> = {
  tamano: rasgoLabel,
  conducta: rasgoLabel,
  tipo: tipoLabel,
  sociabilidad: (codigo) => (dict("es").soc as Record<string, string>)[codigo] || codigo,
  modelo: (codigo) => (codigo === "mensual" ? "Cada mes" : "Por servicio"),
};

export function formularioLegible(dep: boolean): void {
  void dep;
  requestAnimationFrame(() => {
    document.querySelectorAll(".mu-form .mu-field-group").forEach((grupo) => {
      const campo = grupo.querySelector<HTMLInputElement>(".mu-field, .mu-field-check");
      const rotulo = grupo.querySelector("label");
      const error = grupo.querySelector(".mu-field-error");
      if (!campo || !rotulo) return;
      const nombre = campo.id.replace(/^f_n\d+_/, "");
      if (ROTULOS[nombre]) rotulo.textContent = ROTULOS[nombre];
      if (campo.placeholder) campo.placeholder = "";
      if (OPCIONES[nombre]) grupo.querySelectorAll("option").forEach((o) => { if (o.value) o.textContent = OPCIONES[nombre](o.value); });
      if (error) new MutationObserver(() => { if (error.textContent === "Required") error.textContent = "Este dato es obligatorio."; }).observe(error, { childList: true });
    });
  });
}
