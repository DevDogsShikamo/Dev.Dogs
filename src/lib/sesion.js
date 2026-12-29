// Where supabase-js keeps the session (docs/sdd/TASK-040.md). Kept = localStorage. Not kept = this tab only: /boot.js makes
// window.localStorage answer with sessionStorage while the mark is there, so everything the app stores goes with it.
import { purgeKeys } from "./localData.js";

const MARCA = "dd_temporal";
const SALIDA = "dd_salida"; // cookies still to be removed: the person signed out without connection
const CLAVE = /^[kt]_/; // what the page holds in the place of the real token (sitio/sesion.js)

export const temporal = () => sessionStorage.getItem(MARCA) !== null;

// real = the localStorage of the browser. cookie = the published web, whose Worker keeps the token that lasts.
// porDefecto = what the box starts with. mantener(si) = what the person chose; it counts for the next session, not the open one.
export function guardado({ real, cookie, porDefecto }) {
  let quedarse = porDefecto;
  const deCorreo = (k) => k.endsWith("-code-verifier"); // the link of a mail opens in another tab
  const lado = (k) => (deCorreo(k) ? real : localStorage);
  // null = our Worker did not answer.
  const pide = (method, cuerpo, mas) => fetch("/sesion", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo), ...mas })
    .then((r) => (r.headers.get("x-dd-sesion") ? r : null), () => null);

  const pendientes = () => (real.getItem(SALIDA) || "").split(" ").filter(Boolean);
  // Only the beginning, which names the cookie: the whole clave would renew the session until the cookie is gone.
  async function olvidar(clave) {
    const id = clave.slice(0, 10);
    real.setItem(SALIDA, [...new Set([...pendientes(), id])].join(" "));
    const r = await pide("DELETE", { id }, { keepalive: true }); // the page leaves right after
    if (r && r.ok) real.setItem(SALIDA, pendientes().filter((c) => c !== id).join(" "));
  }
  if (cookie) pendientes().forEach(olvidar);

  async function renovar(o) {
    const r = await pide("POST", { clave: JSON.parse(o.body).refresh_token }, { signal: o.signal });
    // On any 4xx supabase-js ends the session and the unsent changes go with it: only the Worker's own "no" may.
    return r && (r.ok || r.status === 401) ? r : new Response("{}", { status: 503 });
  }

  return {
    mantener: (si) => { quedarse = si; },
    fetch: (url, o) => (cookie && String(url).includes("/auth/v1/token?grant_type=refresh_token") ? renovar(o) : fetch(url, o)),
    almacen: {
      getItem: (k) => lado(k).getItem(k),
      async setItem(k, v) {
        if (deCorreo(k)) return real.setItem(k, v);
        // A code or a new password renews the session of the same person: it stays where it was, with its cookie.
        const s = JSON.parse(v), antes = JSON.parse(localStorage.getItem(k) || "{}"), nueva = !antes.user || antes.user.id !== s.user?.id;
        const enPestana = nueva ? !quedarse : temporal();
        if (cookie && !CLAVE.test(s.refresh_token)) {
          const clave = nueva ? (enPestana ? "t_" : "k_") + crypto.randomUUID() : antes.refresh_token;
          const r = await pide("PUT", { clave, refresh_token: s.refresh_token });
          if (!r || !r.ok) throw Object.assign(new Error("No pudimos guardar tu sesión. Revisa tu conexión e intenta de nuevo."), { name: "AuthError", __isAuthError: true, status: 0 });
          s.refresh_token = clave;
        }
        // This tab was at /login since before somebody else signed in and stayed: that session leaves the device.
        if (antes.user && nueva && !enPestana) {
          purgeKeys(localStorage);
          if (cookie) olvidar(antes.refresh_token);
        }
        if (nueva && enPestana) {
          const idioma = localStorage.getItem("muten:i18n:lang");
          sessionStorage.setItem(MARCA, "1");
          if (idioma) localStorage.setItem("muten:i18n:lang", idioma);
        }
        localStorage.setItem(k, JSON.stringify(s));
      },
      async removeItem(k) {
        const clave = cookie && !deCorreo(k) && JSON.parse(localStorage.getItem(k) || "{}").refresh_token;
        lado(k).removeItem(k);
        if (clave) olvidar(clave);
      },
    },
  };
}
