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
