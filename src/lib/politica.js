// Single source of the version of the legal documents the user accepts (terms of use + data policy
// since 2026-10-20b; the `politicas.documentos` column says which ones each version covers).
// The consent pages pass it to provision_negocio / redeem_invite, the policy pages show it, and the
// migration seeds the same string into `politicas` (tests/security/consent.test.mjs fails if they drift).
// DRAFT: pending legal review. Bump the version (and add a `politicas` row) whenever the text changes.
export const POLITICA_VERSION = "2027-01-01b-borrador";

// Current versions of the role notice (clients) and of the Términos para negocios (business owners), the
// acceptances the /aceptar-condiciones gate records in `aceptaciones`. Mirrors public.version_vigente()
// (latest in 20261026120002_politica_lote_c2.sql; tests/security/aceptaciones.test.mjs fails if they drift).
// A business policy (politica_negocio) has no constant: its version is the one the business published.
// DRAFT: bump the constant AND the SQL function together whenever the text of AvisoRol or TerminosNegocio changes.
export const AVISO_ROL_VERSION = "2026-10-22-borrador";
export const TERMINOS_NEGOCIO_VERSION = "2026-10-26b-borrador";
// Authorization to use the identity document (public.autorizacion_doc_vigente(), 20261125100002_identidad_persona.sql).
export const AUTORIZACION_DOC_VERSION = "2026-12-08-borrador";
export function autorizacionDocVersion() { return AUTORIZACION_DOC_VERSION; }

// The version of the pending document of the gate ("aviso_rol" | "terminos_negocio").
export function condicionesVersion(tipo) {
  return tipo === "terminos_negocio" ? TERMINOS_NEGOCIO_VERSION : AVISO_ROL_VERSION;
}

// The version as shown to the reader: the internal "-borrador" suffix stays in the stored id only.
export function versionVisible(v) {
  return String(v ?? "").replace(/-borrador$/, "");
}

export function politicaVersion() {
  return POLITICA_VERSION;
}

// The consent modal unlocks "Acepto" once its document has been scrolled to the end. Called from the
// scroll action of the document body.
export function alFinal(id) {
  const el = document.getElementById(id);
  return !!el && el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
}

// The router does not scroll to a #hash: after every navigation (an in-app link such as the landing
// footer "Contacto" -> /privacidad#derechos, or a hash link of the /politicas index, which fires
// popstate and re-renders the page) it runs scrollTo(0,0) and focuses <main>, which cancels the smooth
// scroll of html{scroll-behavior:smooth}. So the page jumps to the anchor itself, after the router is done.
export function irAlAncla() {
  const id = location.hash.slice(1);
  if (id) requestAnimationFrame(() => setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "instant", block: "start" }), 0));
}

// The user dismissed the notice of a new policy version ("Entendido"): record that version (consentimiento_aceptar;
// registro_legal logs it with the time). Fire and forget: if it fails, the notice comes back at the next sign-in.
export function politicaVista(v) {
  var supa = globalThis.__supa;
  if (supa && v) supa.rpc("consentimiento_aceptar", { p_politica: v }).then(function () {}, function () {});
}
