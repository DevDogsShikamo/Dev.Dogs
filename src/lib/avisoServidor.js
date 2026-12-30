// The notices of the bell are written in Spanish by the database (notificacion_crear in supabase/migrations). Here each known form
// is said in the language of the page; what people wrote (names of dogs, services and outings) stays as it is, and a form that is not
// here is shown as it came.
import { DIASC, fechaDe, tx } from "./t.js";

const DIAS = ["lun", "mar", "mie", "jue", "vie", "sab", "dom"];
// "lun, mie", "mar 08:00", "jue tarde"
const dias = (s) => s.split(", ").map((d) => {
  const [dia, ...hora] = d.split(" "), franja = { "mañana": tx("en la mañana"), tarde: tx("en la tarde"), "sin hora": tx("sin hora") };
  return [DIASC[DIAS.indexOf(dia)] ?? dia, franja[hora.join(" ")] ?? hora.join(" ")].join(" ").trim();
}).join(", ");
const FORMAS = [
  [/^Calificación (\d) de 5$/, (n) => tx("Calificación: %1 de 5", n)],
  [/^((?:.* · )?)Aparece una persona$/, (perros) => perros + tx("Aparece una persona")],
  [/^((?:.* · )?)Aparece un menor de edad$/, (perros) => perros + tx("Aparece un menor de edad")],
  [/^((?:.* · )?)Otro motivo$/, (perros) => perros + tx("Otro motivo")],
  [/^(.* · )antes ([^·]*)$/, (nueva, antes) => nueva + tx("antes: %1", antes)],
  [/^El cliente canceló el plan mensual de (.*); sigue hasta el ([^;]*)\.$/, (perro, dia) => tx("El cliente canceló el plan mensual de %1; sigue hasta el %2.", perro, dia)],
  [/^El cliente retiró a (.*) de una salida fija\.$/, (perro) => tx("El cliente retiró a %1 de una salida fija.", perro)],
];
// The ones of the bot are made of pieces: "Programado por WhatsApp: Nala en Mañanas (lun, mie); sin salida para: jue tarde".
const TROZOS = [
  [/^WhatsApp: confirmaste una programación a un número que no es de ningún cliente$/, () => tx("WhatsApp: confirmaste una programación a un número que no es de ningún cliente")],
  [/^WhatsApp: confirmaste una programación, pero el cliente no pidió días en las últimas 48 horas$/, () => tx("WhatsApp: confirmaste una programación, pero el cliente no pidió días en las últimas 48 horas")],
  [/^WhatsApp: confirmaste una programación, pero no sé de qué perro$/, () => tx("WhatsApp: confirmaste una programación, pero no sé de qué perro")],
  [/^WhatsApp: los días que confirmaste no son los que pidió el cliente$/, () => tx("WhatsApp: los días que confirmaste no son los que pidió el cliente")],
  [/^no se programó nada$/, () => tx("no se programó nada")],
  [/^Programado por WhatsApp: (.*)$/, (que) => tx("Programado por WhatsApp: %1", que === "nada" ? tx("nada") : trozo(que))],
  [/^sin salida para: (.*)$/, (d) => tx("sin salida para: %1", dias(d))],
  [/^días que el cliente no pidió: (.*)$/, (d) => tx("días que el cliente no pidió: %1", dias(d))],
  [/^errores: (.*)$/, (e) => tx("errores: %1", trozo(e))],
  [/^(.*) ya sale todos los días en (.*)$/, (perro, salida) => tx("%1 ya sale todos los días en %2", perro, salida)],
  [/^(.*) en (.*) \(((?:(?:lun|mar|mie|jue|vie|sab|dom)(?:, )?)+)\)$/, (perro, salida, d) => tx("%1 en %2 (%3)", perro, salida, dias(d))],
  [/^Asistencia por WhatsApp( \(de ayer\))?: (\d+) salieron, (\d+) no salieron$/, (ayer, si, no) => ayer ? tx("Asistencia por WhatsApp (de ayer): %1 salieron, %2 no salieron", si, no) : tx("Asistencia por WhatsApp: %1 salieron, %2 no salieron", si, no)],
  [/^sin reconocer: (.*)$/, (nombres) => tx("sin reconocer: %1", nombres)],
];
const pasa = (formas, s) => { for (const [forma, dice] of formas) { const m = s.match(forma); if (m) return dice(...m.slice(1)); } };
const trozo = (s) => pasa(TROZOS, s) ?? s;

export function avisoServidor(resumen) {
  const s = resumen.replace(/\b(\d\d)\/(\d\d)\/(\d{4})\b/g, (_, d, m, a) => fechaDe(`${a}-${m}-${d}T12:00:00-05:00`));
  return pasa(FORMAS, s) ?? (/WhatsApp/.test(s) ? s.split("; ").map(trozo).join("; ") : s);
}
