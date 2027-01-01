// One dialog for every code DevDogs mails (confirmacion.store, drawn by the shell, fed by the ConfirmarBridge Custom).
// Codes and not links: a link opens the phone's browser, never the app.
// Step-up confirmation (20261209110001): money, people and legal-data actions refuse a session that did not confirm an
// emailed code in the last 15 minutes (confirmacion_requerida); a right code starts a fresh session whose JWT records
// the confirmation, and the action is retried. Sign-up and password recovery (SupaAuthForm.js) ask theirs here too.
import type { User } from "@supabase/supabase-js";
import { supa } from "./authActions";
import { tx } from "./t.js";

type Aviso = { abierto?: boolean; motivo?: string; enviando?: boolean; error?: string };
type Pedido = {
  correo: string;
  tipo: "email" | "signup" | "recovery";
  motivo: string; // what the dialog says
  enviar: () => Promise<{ error: unknown }>;
  listo: (user: User) => void;
  cancelar?: () => void;
};
let pedido: Pedido | null = null;

function avisar(d: Aviso): void {
  window.dispatchEvent(new CustomEvent("dd:confirmar", { detail: d }));
  // A phone shows the keyboard of numbers.
  if (d.abierto) requestAnimationFrame(() => document.querySelector(".dd-confirm-in")?.setAttribute("inputmode", "numeric"));
}

export function exigeConfirmacion(err: unknown): boolean {
  return String((err as { message?: unknown } | null)?.message || "").indexOf("confirmacion_requerida") >= 0;
}

// enviado: the mail already went out (signUp sends it).
export function pedirCodigo(p: Pedido, enviado?: boolean): void {
  pedido = p;
  if (enviado) avisar({ abierto: true, motivo: p.motivo, enviando: false, error: "" });
  else confirmarReenviar();
}
(globalThis as Record<string, unknown>).__ddPedirCodigo = pedirCodigo; // SupaAuthForm.js cannot import

// Called by data.ts when an action came back with confirmacion_requerida. Cancelling undoes its optimistic change.
export function pedirConfirmacion(fn: () => void, cancelar: () => void): void {
  supa.auth.getSession().then(function (g) {
    const correo = (g.data.session && g.data.session.user.email) || "";
    pedirCodigo({
      correo, tipo: "email", listo: fn, cancelar,
      motivo: tx("Por seguridad, esta acción pide un código. Te lo enviamos a %1.", correo),
      enviar: () => supa.auth.signInWithOtp({ email: correo, options: { shouldCreateUser: false } }),
    }, !correo);
    if (!correo) avisar({ motivo: "", error: tx("Tu sesión terminó: vuelve a entrar.") });
  });
}

export function confirmarCodigo(codigo: string): void {
  const p = pedido;
  const c = String(codigo || "").replace(/\D/g, "");
  if (!p) return;
  if (c.length < 6 || c.length > 10) { avisar({ error: tx("Escribe el código completo que te enviamos al correo.") }); return; } // the OTP length is a project setting (6 to 10)
  avisar({ enviando: true, error: "" });
  supa.auth.verifyOtp({ email: p.correo, token: c, type: p.tipo }).then(function (r) {
    // Without a status the answer was lost, or the session could not be kept (sesion.js): the code may be spent already.
    if (r.error) { avisar({ enviando: false, error: r.error.status ? tx("El código no es correcto o ya venció.") : tx("Se cortó la conexión. Revísala y pide otro código.") }); return; }
    avisar({ abierto: false, enviando: false, error: "" });
    pedido = null;
    p.listo(r.data.user as User);
  });
}

export function confirmarReenviar(): void {
  const p = pedido;
  if (!p) return;
  avisar({ abierto: true, motivo: p.motivo, enviando: true, error: "" });
  p.enviar().then(function (r) {
    avisar({ enviando: false, error: r.error ? tx("No pudimos enviar el código. Espera un minuto y pide otro.") : "" });
  });
}

export function confirmarCancelar(): void {
  avisar({ abierto: false, enviando: false, error: "" });
  const p = pedido;
  pedido = null;
  if (p && p.cancelar) p.cancelar();
}
