// Step-up confirmation (20261209110001): money, people and legal-data actions refuse a session that did not
// confirm an emailed code in the last 15 minutes (confirmacion_requerida). Here the app sends the code to the
// account's email, the shell shows the dialog (confirmacion.store, fed by the ConfirmarBridge Custom), and a
// right code — which starts a fresh session whose JWT records the confirmation — retries the action.
import { supa } from "./authActions";

type Aviso = { abierto?: boolean; correo?: string; enviando?: boolean; error?: string };
let reintentar: (() => void) | null = null;
let alCancelar: (() => void) | null = null;
let correo = "";

function avisar(d: Aviso): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("dd:confirmar", { detail: d }));
}

export function exigeConfirmacion(err: unknown): boolean {
  return String((err as { message?: unknown } | null)?.message || "").indexOf("confirmacion_requerida") >= 0;
}

function enviar(): void {
  supa.auth.getSession().then(function (g) {
    correo = (g.data.session && g.data.session.user.email) || "";
    if (!correo) { avisar({ abierto: true, correo: "", enviando: false, error: "Tu sesión terminó: vuelve a entrar." }); return; }
    avisar({ abierto: true, correo: correo, enviando: true, error: "" });
    supa.auth.signInWithOtp({ email: correo, options: { shouldCreateUser: false } }).then(function (r) {
      avisar({ enviando: false, error: r.error ? "No pudimos enviar el código. Espera un minuto y pide otro." : "" });
    });
  });
}

// Called by data.ts when an action came back with confirmacion_requerida.
export function pedirConfirmacion(fn: () => void, cancelar: () => void): void {
  reintentar = fn;
  alCancelar = cancelar;
  enviar();
}

export function confirmarCodigo(codigo: string): void {
  const c = String(codigo || "").replace(/\D/g, "");
  if (c.length < 6 || c.length > 10) { avisar({ error: "Escribe el código completo que te enviamos al correo." }); return; } // the OTP length is a project setting (6 to 10)
  avisar({ enviando: true, error: "" });
  supa.auth.verifyOtp({ email: correo, token: c, type: "email" }).then(function (r) {
    if (r.error) { avisar({ enviando: false, error: "El código no es correcto o ya venció." }); return; }
    avisar({ abierto: false, enviando: false, error: "" });
    const fn = reintentar;
    reintentar = null;
    alCancelar = null;
    if (fn) fn();
  });
}

export function confirmarReenviar(): void {
  enviar();
}

export function confirmarCancelar(): void {
  avisar({ abierto: false, enviando: false, error: "" });
  const fn = alCancelar;
  reintentar = null;
  alCancelar = null;
  if (fn) fn(); // undo the optimistic change of the refused action
}
