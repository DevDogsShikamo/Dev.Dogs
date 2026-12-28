// What Byte's widget shows on the phone's home screen (docs/sdd/TASK-033.md). It is painted with the app closed, so the
// page leaves it the frames of the coming days and its buttons; the native part (nativo/android) only picks one.
import { fechaCo, islaVista } from "./isla.js";
const MIN = 60000, DIA = 1440 * MIN;

const TXT = {
  es: { nuevo: "Abre DevDogs y te cuento qué hay de nuevo.", programar: "Programar", conectar: "Conectar", agenda: "Agenda" },
  en: { nuevo: "Open DevDogs and I'll tell you what's new.", programar: "Schedule", conectar: "Connect", agenda: "Schedule" },
};

// filas as in islaVista, read for today and the next `dias` days. Each frame holds from `desde` (ms) until the next one.
export function cuadrosDe(filas, ahora, lang, dias) {
  const hoy = fechaCo(ahora), cero = Date.parse(hoy + "T00:00:00-05:00"), fin = cero + dias * DIA;
  const cortes = new Set([ahora, fin]);
  for (let d = cero; d < fin; d += DIA) for (const hora of [0, 6, 22]) cortes.add(d + hora * 60 * MIN);
  for (const f of filas) {
    const inicio = Date.parse(`${f.fecha}T${f.hora}:00-05:00`); // NaN without a time: the filter drops it
    cortes.add(inicio - 15 * MIN).add(inicio);
  }
  return [...cortes].filter((t) => t >= ahora && t <= fin).sort((a, b) => a - b).map((desde) => {
    const v = islaVista(filas, desde, lang), hora = new Date(desde - 300 * MIN).getUTCHours();
    // "Nothing ahead" is only known for the day it was read.
    const sabe = desde < fin && (v.clave || fechaCo(desde) === hoy);
    return { desde, texto: sabe ? v.reposo : TXT[lang].nuevo, cara: v.aviso ? "aviso" : hora < 6 || hora >= 22 ? "dormido" : "tranquilo" };
  }).filter((c, i, todos) => !i || c.texto !== todos[i - 1].texto || c.cara !== todos[i - 1].cara);
}

// ir = a section of the portal of that role; IrBridge refuses any other.
export function botonesDe(rol, dueno, lang) {
  const t = TXT[lang], par = (programar, conectar) => [{ texto: t.programar, ir: programar }, { texto: t.conectar, ir: conectar }];
  if (rol === "cliente") return par("reservar", "perfil");
  if (rol === "empresa") return par("salidas", dueno ? "clientes" : "paseadores"); // the office does not see the clients' phones
  if (rol === "paseador") return dueno ? par("gruposadmin", "invitar") : [{ texto: t.agenda, ir: "agenda" }];
  return [];
}
