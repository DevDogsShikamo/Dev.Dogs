// What only the phone app does. authActions.ts loads this file inside the app; the web never downloads it.
import { Directory, Filesystem } from "@capacitor/filesystem";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Share } from "@capacitor/share";
import { currentUid, supa, toast } from "./authActions";
import { pageAll } from "./localData.js";
import { avisosDe } from "./avisos.js";
import { fechaCo } from "./isla.js";

// ---- Downloads: a WebView ignores <a download>, so the phone's own "share or save" sheet opens with the file ----
const CARPETA = "exportes";
// They carry names and money: the copy of the last time goes away when the app opens (signing out reloads it too).
Filesystem.rmdir({ path: CARPETA, directory: Directory.Cache, recursive: true }).catch(() => {});

export function compartir(nombre: string, archivo: Blob): void {
  const lector = new FileReader();
  lector.onload = () => {
    Filesystem.writeFile({ path: CARPETA + "/" + nombre, data: String(lector.result).split(",")[1], directory: Directory.Cache, recursive: true })
      .then((f) => Share.share({ files: [f.uri] }).catch(() => {})) // closing the sheet is not a failure
      .catch(() => toast("No se pudo guardar el archivo"));
  };
  lector.readAsDataURL(archivo);
}

// ---- Notices with the app closed: the phone schedules them itself, no server ------------------------------------
type Fila = { fecha: string; estado: string; tipo: string; detalle: { hora?: string; mensualidad?: string } | null; perros: { id: string; nombre: string; en_celo: boolean; enfermedad_contagiosa: boolean } | null };

async function programar(): Promise<void> {
  const uid = currentUid();
  const puestos = (await LocalNotifications.getPending()).notifications;
  const quitar = (n: { id: number }[]) => (n.length ? LocalNotifications.cancel({ notifications: n.map(({ id }) => ({ id })) }) : undefined);
  if (!uid) { await quitar(puestos); await LocalNotifications.removeAllDeliveredNotifications(); return; }

  const { data: perfil, error: sinPerfil } = await supa.from("profiles").select("rol").eq("id", uid).maybeSingle();
  if (sinPerfil) return; // no signal: what is scheduled stays
  const rol = perfil?.rol, ahora = Date.now();
  let filas: Fila[] = [];
  if (rol === "paseador" || rol === "cliente") {
    const { data, error } = await pageAll(() => {
      const q = supa.from("prestaciones").select("id,fecha,estado,tipo,detalle,perros(id,nombre,en_celo,enfermedad_contagiosa)")
        .eq("estado", "programado").gte("fecha", fechaCo(ahora)).lte("fecha", fechaCo(ahora + 7 * 864e5)).order("fecha").order("id");
      return rol === "paseador" ? q.eq("cuidador_id", uid) : q;
    }) as { data: Fila[] | null; error: unknown };
    if (error) return;
    // A dog in heat or contagious stays home (as in the walker's day, DataBootstrap.js): nothing to announce to him.
    const enCasa = (f: Fila) => rol === "paseador" && (f.perros?.en_celo || f.perros?.enfermedad_contagiosa) && ["paseo", "guarderia", "adiestramiento"].includes(f.tipo);
    filas = (data || []).filter((f) => !enCasa(f));
  }
  const avisos = avisosDe(filas.map((f) => ({
    fecha: f.fecha, estado: f.estado, tipo: f.tipo, hora: f.detalle?.hora, mensual: !!f.detalle?.mensualidad,
    perro: f.perros?.nombre || "Perro", perroId: f.perros?.id,
  })), ahora, rol === "paseador" && (globalThis as { __lang?: string }).__lang === "en" ? "en" : "es");
  if (currentUid() !== uid) return; // signed out while it read

  await quitar(puestos.filter((p) => !avisos.some((a) => a.id === p.id)));
  if (!avisos.length) return;
  // The phone asks once, and only when there is an outing to announce. After a "no" it is not asked again from here.
  let permiso = (await LocalNotifications.checkPermissions()).display;
  if (permiso === "prompt") permiso = (await LocalNotifications.requestPermissions()).display;
  if (permiso !== "granted") return;
  // Not exact: exact alarms send the person to a settings screen. Android may deliver it a few minutes late.
  await LocalNotifications.schedule({ notifications: avisos.map((a) => ({ id: a.id, title: "DevDogs", body: a.body, isExactNotification: false, schedule: { at: a.at, allowWhileIdle: true } })) });
}

// One at a time, a second after the last change; the calls that arrive meanwhile are one more turn.
let reloj = 0, turno: Promise<void> = Promise.resolve();
function pronto(): void {
  clearTimeout(reloj);
  reloj = window.setTimeout(() => { turno = turno.then(programar).catch(() => {}); }, 1000);
}
supa.auth.onAuthStateChange(pronto); // fires on start too
window.addEventListener("supa:refresh", pronto);
window.addEventListener("lang:changed", pronto);
document.addEventListener("visibilitychange", () => { if (!document.hidden) pronto(); });
