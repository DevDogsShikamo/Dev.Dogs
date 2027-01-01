// What a screen reader is told when the page changes (docs/sdd/TASK-051.md): the title of the window says where the person is, a
// section that opens takes the reading to its main heading, a field says its error, and a search how many it found.
import { tx } from "./t.js";

const NOMBRES = {
  "/login": tx("Entrar"), "/signup": tx("Crear cuenta"), "/unirse": tx("Usa tu código"), "/nueva-clave": tx("Nueva contraseña"),
  "/privacidad": tx("Política de tratamiento de datos"), "/politicas": tx("Términos y políticas"), "/manual": tx("Manual de uso"), "/mis-datos": tx("Mis datos"),
  "/verificar-documento": tx("Verifica tu identidad"), "/completar-registro": tx("Completar registro"), "/aceptar-politica": tx("Antes de continuar"), "/aceptar-condiciones": tx("Antes de continuar"), "/negocios": tx("Explorar negocios"),
};
let titulo = null; // the main heading on screen
let pistas = 0;

// The error written under a field is read with the field, and stops when it is right.
function errores() {
  for (const f of document.querySelectorAll(".gfield, .vf-field")) {
    const campo = f.querySelector("input, select"), pista = f.querySelector(".gfield-hint, .vf-hint");
    if (!campo || campo.getAttribute("aria-describedby") === (pista ? pista.id : null)) continue;
    if (pista) {
      pista.id ||= "pista-" + ++pistas;
      campo.setAttribute("aria-describedby", pista.id);
      campo.setAttribute("aria-invalid", "true");
    } else for (const a of ["aria-describedby", "aria-invalid"]) campo.removeAttribute(a);
  }
}

// Said once the person stops typing.
let espera = 0, voz = null;
function buscando(e) {
  const lista = e.target.closest(".dd-cat-search")?.closest(".dd-lista");
  if (!lista) return;
  if (!voz) {
    voz = document.body.appendChild(document.createElement("div"));
    voz.className = "dd-oculto";
    voz.setAttribute("role", "status");
  }
  clearTimeout(espera);
  espera = setTimeout(() => {
    const n = lista.querySelectorAll(".dd-fila").length;
    voz.textContent = n === 1 ? tx("1 resultado") : tx("%1 resultados", n);
  }, 700);
}

function mirar() {
  errores();
  const salto = document.querySelector(".mu-skip-link"), dicho = tx("Saltar al contenido");
  if (salto && salto.textContent !== dicho) salto.textContent = dicho; // Muten writes it in English
  const h = document.querySelector('.dd-content :is(h1, [aria-level="1"])');
  const donde = h ? (document.querySelector(".dd-side .dd-on") ?? h).textContent.trim() : document.querySelector(".mg-nombre")?.textContent ?? NOMBRES[location.pathname];
  const nombre = donde ? donde + " | DevDogs" : "DevDogs";
  if (document.title !== nombre && !document.title.startsWith("DevDogs: ")) document.title = nombre; // "DevDogs: …" is an order for the program (barra.js)
  if (!h || h === titulo) return;
  const otra = titulo && titulo.textContent !== h.textContent; // the same words are the same section drawn again
  titulo = h;
  h.tabIndex = -1;
  if (otra && !document.activeElement.closest("input, textarea, select, [role=dialog]")) h.focus({ preventScroll: true });
}

if (typeof document !== "undefined") {
  document.addEventListener("input", buscando);
  new MutationObserver(mirar).observe(document.documentElement, { childList: true, subtree: true });
  mirar();
}
