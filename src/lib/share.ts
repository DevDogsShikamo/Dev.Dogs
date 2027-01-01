// Clipboard + invitation-link helpers. Called as side-effect statements from Muten
// actions (copiar códigos/links) and a page effect (prefill /unirse from the URL).
// Feedback reuses the same "toast" window event that Toast.js listens for.
import { toast, web } from "./authActions";
import { tx } from "./t.js";

function write(text: string): void {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => toast(tx("Copiado ✓")),
        () => toast(tx("No se pudo copiar")),
      );
    } else {
      toast(tx("No se pudo copiar"));
    }
  } catch {
    toast(tx("No se pudo copiar"));
  }
}

// Link con el código precargado: el invitado lo abre y solo pone correo + contraseña.
export function inviteLink(codigo: string): string {
  return web + "/unirse?codigo=" + encodeURIComponent((codigo || "").trim());
}

export function copiarCodigo(codigo: string): void {
  write((codigo || "").trim());
}

export function copiarLink(codigo: string): void {
  write(inviteLink(codigo));
}

// The address of the public page of a business: the one of the published web, also from the apps.
export function paginaLink(slug: string): string {
  return web + "/negocio/" + slug;
}
export function copiarPagina(slug: string): void {
  write(paginaLink(slug));
}

// Lee ?codigo=XXX de la URL (para precargar el campo en /unirse). "" si no hay.
export function codigoDeURL(): string {
  try {
    return new URLSearchParams(location.search).get("codigo") || "";
  } catch {
    return "";
  }
}
