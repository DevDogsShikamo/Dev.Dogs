// Byte's island in the program (docs/sdd/TASK-043.md). It knows nothing by itself: the app's page (src/lib/isla.js) answers
// with what to write. The program is told things in the title of this window (src-tauri/src/main.rs).
const TXT = {
  es: { abrir: "Abrir DevDogs", nada: "Entra a DevDogs y te cuento qué hay hoy." },
  en: { abrir: "Open DevDogs", nada: "Open DevDogs and I'll tell you what's next." },
};
const $ = (s) => document.querySelector(s);
const isla = $("#isla"), pildora = $(".isla-pildora"), abrir = $(".isla-abrir"), voz = $("[role=status]");
const poner = (el, texto) => { if (el.textContent !== texto) el.textContent = texto; };

// v = { texto, corto, luego, aviso, lang } or null when nothing is known.
function pinta(v) {
  const lang = v ? v.lang : "es", t = TXT[lang], corto = v ? v.corto : "";
  document.documentElement.lang = lang;
  isla.classList.toggle("isla-aviso", !!v && v.aviso);
  poner(pildora.lastChild, corto);
  pildora.setAttribute("aria-label", corto ? "Byte: " + corto : "Byte");
  abrir.setAttribute("aria-label", t.abrir);
  abrir.title = t.abrir;
  poner($(".isla-info p"), v ? v.texto : t.nada);
  document.querySelectorAll("li").forEach((li, i) => poner(li, (v && v.luego[i]) || ""));
  // Screen readers hear a notice once, not every minute.
  if (!v || !v.aviso) poner(voz, "");
  else if (!voz.textContent) poner(voz, v.texto);
}

const canal = new BroadcastChannel("byte");
let calladas = 0; // questions without an answer: after three, what it says may be of a session that is over
canal.onmessage = (e) => { calladas = 0; pinta(e.data); };
function pregunta() {
  if (++calladas > 3) pinta(null);
  canal.postMessage("?");
}
pinta(null);
pregunta();
setInterval(pregunta, 10000);

// The window grows before the card and shrinks after it, so the card always moves inside.
let raton = 0, marco = 0, fija = false;
function abre(si) {
  if (isla.classList.contains("isla-abierta") === si) return;
  clearTimeout(marco);
  if (si) document.title = "Byte abierta";
  else marco = setTimeout(() => { document.title = "Byte"; }, 350);
  isla.classList.toggle("isla-abierta", si);
  pildora.setAttribute("aria-expanded", String(si));
}
const enUnRato = (si, ms) => { clearTimeout(raton); if (!fija) raton = setTimeout(abre, ms, si); };
document.documentElement.addEventListener("pointerenter", () => enUnRato(true, 260));
document.documentElement.addEventListener("pointerleave", () => enUnRato(false, 420));
pildora.onclick = () => { clearTimeout(raton); fija = !fija; abre(fija); };
abrir.onclick = () => { clearTimeout(raton); fija = false; document.title = "Byte app"; abre(false); };
