// Byte's island in the program (docs/sdd/TASK-043.md and TASK-046.md): the component of Byte, closed or open. It knows nothing by itself: the app's
// page (src/lib/isla.js) answers with what to write. The program is told things in the title of this window (src-tauri/src/main.rs).
const NADA = { titulo: "Entra a DevDogs y te cuento qué hay hoy.", cuando: "", aviso: "", luego: [], lang: "es" };
const isla = document.querySelector("byte-buddy"), voz = document.querySelector("[role=status]");
const poner = (el, texto) => { if (el.textContent !== texto) el.textContent = texto; };

// v = { titulo, cuando, aviso, luego, lang } or null when nothing is known.
function pinta(v) {
  const { titulo, cuando, aviso, luego, lang } = v || NADA;
  document.documentElement.lang = isla.lang = lang;
  isla.setAttribute("titulo", titulo);
  isla.setAttribute("detalle", cuando);
  if (aviso) isla.setAttribute("aviso", aviso); else isla.removeAttribute("aviso");
  isla.setAttribute("aria-label", ["Byte", aviso || cuando].filter(Boolean).join(": "));
  isla.querySelectorAll("li").forEach((li, i) => poner(li, luego[i] || ""));
  // Screen readers hear a notice once, not every minute; and minimised, he comes down to give it.
  if (aviso && !voz.textContent) { poner(voz, titulo + ": " + aviso); if (tapada()) asoma(true); }
  else if (!aviso && voz.textContent) { poner(voz, ""); recoge(); }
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

// Byte looks at the mouse on the whole screen, and this page hears it only on top of him: the program says where it is.
globalThis.mira = (clientX, clientY) => { if (!abierta && !tapada()) window.dispatchEvent(new PointerEvent("pointermove", { clientX, clientY })); };

// The window makes room before the card grows and takes it back when it has shrunk, so all that is seen moving is the island.
const PASO = 400, SITIO = 50; // ms: SITIO is what the program takes to hear the title
let raton = 0, sitio = 0, fija = false, abierta = false, vuelo = [];
// Folding, the eyes of the card stop following the pointer: those of the closed island are where they were.
const alFrente = (si) => isla.shadowRoot.querySelectorAll(".eye").forEach((ojo) => { ojo.style.cssText = si ? "--lx:0px;--ly:0px;transition:transform .3s" : ""; });
function abre(si) {
  if (abierta === si) return;
  abierta = si;
  clearTimeout(sitio);
  if (vuelo.length) gira(si);
  else if (si) { document.title = "Byte abierta"; sitio = setTimeout(crece, SITIO); }
  else document.title = "Byte";
}
// From wherever it is, the other way. It folds by the clock and not by the "finish" of the animation, which may arrive after the turn
// or never; and not with reverse(), which starts again from the other end when nothing has moved yet.
function gira(si) {
  const va = vuelo[0].currentTime;
  vuelo.forEach((v) => { v.playbackRate = si ? 1 : -1; if (si ? va < v.effect.getTiming().duration : va > 0) v.play(); });
  alFrente(!si);
  if (!si) sitio = setTimeout(pliega, va + SITIO);
}
// The open card starts cut to the shape of the closed one, with the face of the closed one inside: the cut grows, the face fades
// and the eyes go to their place. Closing is the same backwards.
function crece() {
  const cara = isla.shadowRoot, $ = (s) => cara.querySelector(s), caja = (s) => $(s).getBoundingClientRect();
  const antes = isla.getBoundingClientRect(), corte = caja(".surface"), ojos = ["#eyeLb", "#eyeRb"].map(caja), copia = isla.cloneNode();
  isla.setAttribute("mode", "isla-abierta");
  const tarjeta = $(".panel"), de = caja(".panel");
  copia.setAttribute("toggle", "off");
  copia.setAttribute("aria-hidden", "true");
  copia._mirada = isla._mirada;
  copia.style.cssText = `position:absolute;z-index:1;top:${antes.top - de.top}px;left:${antes.left - de.left}px;width:${antes.width}px`;
  tarjeta.prepend(copia);
  copia.shadowRoot.querySelector(".surface").style.cssText = "background:none;box-shadow:none"; // the card is already that white
  const duration = matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : PASO;
  const va = (el, ...cuadros) => el.animate(cuadros, { duration, easing: "cubic-bezier(.4,0,.2,1)", fill: "both" });
  vuelo = [
    va(tarjeta, { clipPath: `inset(0 ${de.right - corte.right}px ${de.bottom - corte.bottom}px ${corte.left - de.left}px round ${corte.height / 2}px)` }, { clipPath: "inset(-4rem round 5.875rem)" }),
    va(copia, { opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }),
    ...[".info", ".abrir"].map((s) => va($(s), { opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 })),
    ...[".eye.l", ".eye.r"].map((s, i) => {
      copia.shadowRoot.querySelector(["#eyeLb", "#eyeRb"][i]).style.display = "none";
      const o = ojos[i], a = caja(s), medio = (r) => [r.x + r.width / 2, r.y + r.height / 2], [x, y] = medio(o), [x2, y2] = medio(a);
      return va($(s), { translate: `${x - x2}px ${y - y2}px`, scale: o.width / a.width }, { translate: "0px 0px", scale: 1 });
    }),
  ];
  if (fija) $(".abrir").focus(); // opened by hand: the keyboard goes on from here, and Escape is heard
}
function pliega() {
  const foco = document.activeElement === isla;
  vuelo = [];
  isla.setAttribute("mode", "isla");
  if (foco) isla.focus();
  document.title = "Byte";
  recoge();
}

// Minimised, he rests tucked into the top edge (isla.css); the pointer, a click or a notice bring him down.
const minimo = () => localStorage.getItem("dd_byte") === "minimizado", tapada = () => isla.classList.contains("tapada");
function asoma(si) {
  clearTimeout(sitio);
  if (si) document.title = "Byte"; else isla.classList.add("tapada");
  sitio = setTimeout(() => { if (si) isla.classList.remove("tapada"); else document.title = "Byte minimizada"; }, si ? SITIO : PASO);
}
const recoge = () => { if (!abierta && !vuelo.length && tapada() !== minimo()) asoma(tapada()); };
window.addEventListener("storage", (e) => { if (e.key === "dd_byte") recoge(); }); // chosen in the app

// The computer takes a moment to paint the card the first time, and it jumped: it opens and folds once, unseen, when the program starts.
isla.style.cssText = "opacity:0.01;pointer-events:none";
crece();
setTimeout(gira, PASO, false);
setTimeout(() => { isla.style.cssText = ""; }, 2 * PASO + 2 * SITIO);

const enUnRato = (si, ms) => {
  if (fija) return;
  clearTimeout(raton);
  raton = setTimeout(() => { if (!minimo() || abierta || vuelo.length) abre(si); else if (si) asoma(true); else recoge(); }, ms);
};
const aMano = (si) => { clearTimeout(raton); fija = si; abre(si); };
// Folded with Escape, the island changes under a pointer that is still, and the browser says that it enters again.
let donde = "";
const quieto = (e) => donde === (donde = e.screenX + "," + e.screenY);
isla.addEventListener("pointermove", quieto);
isla.addEventListener("pointerenter", (e) => { if (!quieto(e)) enUnRato(true, 260); });
isla.addEventListener("pointerleave", () => enUnRato(false, 420));
isla.addEventListener("byte-isla", (e) => { // its click, its arrow, Enter and Escape
  e.preventDefault();
  if (abierta || !(tapada() || isla.getAnimations().length)) return aMano(e.detail.abierta);
  fija = true;
  clearTimeout(raton);
  asoma(true); // from the edge he comes down first
  raton = setTimeout(aMano, PASO + SITIO, true);
});
isla.addEventListener("click", () => { if (abierta) fija = true; });
isla.addEventListener("byte-abrir-app", () => { document.title = "Byte app"; aMano(false); });
// The right button opens the menu of the program, and not the one of a browser.
window.addEventListener("contextmenu", (e) => { e.preventDefault(); const antes = document.title; document.title = "Byte menu"; setTimeout(() => { if (document.title === "Byte menu") document.title = antes; }, 2 * SITIO); });
