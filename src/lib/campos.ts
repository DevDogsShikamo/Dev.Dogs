import { rasgoLabel, sociabilidadLabel } from "./estados.js";
import { tipoLabel } from "./svc";
import { tx } from "./t.js";

// Muten's SearchField always renders type="search" with no autocomplete, so phones show the plain keyboard and
// password managers skip the account fields. This gives each account field (matched by the aria-label the pages
// set to its visible label) the input type and autocomplete token the browser expects.
// `dep` is the page state that mounts more fields (a step, a mode); passing it re-runs this when they appear.
const CAMPOS: Record<string, [type: string, autocomplete: string]> = {
  [tx("Correo")]: ["email", "email"],
  [tx("Tu correo")]: ["email", "email"],
  [tx("Nuevo correo")]: ["email", "email"],
  [tx("Tu nombre")]: ["", "name"],
  [tx("Nombre")]: ["", "name"],
  [tx("Tu teléfono")]: ["tel", "tel"],
  [tx("Tu teléfono (opcional)")]: ["tel", "tel"],
  [tx("Teléfono")]: ["tel", "tel"],
  [tx("Número de documento")]: ["", "off"],
  [tx("Contraseña actual")]: ["", "current-password"],
  [tx("Nueva contraseña")]: ["", "new-password"],
  [tx("Confirmar contraseña")]: ["", "new-password"],
};

export function ajustarCampos(dep: string | number | boolean, claveNueva: boolean): void {
  void dep;
  requestAnimationFrame(() => {
    document.querySelectorAll<HTMLInputElement>("input[aria-label]").forEach((el) => {
      const label = el.getAttribute("aria-label") || "";
      // "Contraseña" alone is the sign-in field on /login and the new account's password on signup and /unirse.
      const campo = label === tx("Contraseña") ? ["", claveNueva ? "new-password" : "current-password"] : CAMPOS[label];
      if (!campo) return;
      if (campo[0]) el.type = campo[0];
      el.autocomplete = campo[1] as AutoFill;
    });
    // A Select takes only a written word for its empty choice.
    document.querySelectorAll<HTMLOptionElement>("select option[value='']").forEach((o) => { if (o.textContent === "Elige") o.textContent = tx("Elige"); });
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
// reports a missing value in English; its button takes only a written word. This puts the words a person reads; what the form saves does not change.
// `dep` is the state that opens the form.
const ROTULOS: Record<string, string> = {
  nombre: tx("Nombre"),
  raza: tx("Raza"),
  conducta: tx("Conducta"),
  sociabilidad: tx("Sociabilidad"),
  tipo: tx("Tipo"),
  tamano: tx("Tamaño"),
  celo: tx("En celo"),
  contagio: tx("Enfermedad contagiosa"),
  certificado: tx("Fecha del certificado de salud"),
  tips: tx("Notas"),
  duracion: tx("Duración (minutos)"),
  precio: tx("Precio (COP)"),
  modelo: tx("Cómo se cobra"),
  descripcion: tx("Descripción (opcional)"),
};
const BOTONES: Record<string, string> = { "Guardar perro": tx("Guardar perro"), "Guardar servicio": tx("Guardar servicio"), "Guardar producto": tx("Guardar producto") };
const OPCIONES: Record<string, (codigo: string) => string> = {
  tamano: rasgoLabel,
  conducta: rasgoLabel,
  tipo: tipoLabel,
  sociabilidad: sociabilidadLabel,
  modelo: (codigo) => (codigo === "mensual" ? tx("Cada mes") : tx("Por servicio")),
};

export function formularioLegible(dep: boolean): void {
  void dep;
  requestAnimationFrame(() => {
    document.querySelectorAll(".mu-form button").forEach((b) => { b.textContent = BOTONES[b.textContent || ""] ?? b.textContent; });
    document.querySelectorAll(".mu-form .mu-field-group").forEach((grupo) => {
      const campo = grupo.querySelector<HTMLInputElement>(".mu-field, .mu-field-check");
      const rotulo = grupo.querySelector("label");
      const error = grupo.querySelector(".mu-field-error");
      if (!campo || !rotulo) return;
      const nombre = campo.id.replace(/^f_n\d+_/, "");
      if (ROTULOS[nombre]) rotulo.textContent = ROTULOS[nombre];
      if (campo.placeholder) campo.placeholder = "";
      if (OPCIONES[nombre]) grupo.querySelectorAll("option").forEach((o) => { if (o.value) o.textContent = OPCIONES[nombre](o.value); });
      if (error) new MutationObserver(() => { if (error.textContent === "Required") error.textContent = tx("Este dato es obligatorio."); }).observe(error, { childList: true });
    });
  });
}
