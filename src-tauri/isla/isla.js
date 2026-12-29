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

// The window makes room before the card grows and takes it back when it has shrunk, so all that is seen moving is the card.
const PASO = 400, SITIO = 50; // ms: PASO is the --paso of isla.css; SITIO, what the program takes to hear the title
const cara = $("byte-buddy");
let raton = 0, marco = 0, fija = false, abierta = false, vuelo = [];
function abre(si) {
  if (abierta === si) return;
  abierta = si;
  clearTimeout(marco);
  pildora.setAttribute("aria-expanded", String(si));
  if (si) { document.title = "Byte abierta"; marco = setTimeout(mueve, SITIO); }
  else { mueve(); marco = setTimeout(() => { document.title = "Byte"; }, PASO + SITIO); }
}
// Byte's place changes at once in the page: he is drawn where he was and goes to the new one along with the card.
function mueve() {
  const de = cara.getBoundingClientRect();
  vuelo.forEach((v) => v.cancel());
  isla.classList.toggle("isla-abierta", abierta);
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) return;
  const a = cara.getBoundingClientRect(), como = { duration: PASO, easing: "cubic-bezier(.4,0,.2,1)" }, transformOrigin = "0 0";
  vuelo = [
    pildora.animate([{ transform: `translate(${de.x - a.x}px,${de.y - a.y}px)` }, { transform: "none" }], como),
    cara.animate([{ transformOrigin, transform: `scale(${de.width / a.width})` }, { transformOrigin, transform: "none" }], como),
  ];
}
const enUnRato = (si, ms) => { clearTimeout(raton); if (!fija) raton = setTimeout(abre, ms, si); };
document.documentElement.addEventListener("pointerenter", () => enUnRato(true, 260));
document.documentElement.addEventListener("pointerleave", () => enUnRato(false, 420));
pildora.onclick = () => { clearTimeout(raton); fija = !fija; abre(fija); };
abrir.onclick = () => { clearTimeout(raton); fija = false; document.title = "Byte app"; abre(false); };
