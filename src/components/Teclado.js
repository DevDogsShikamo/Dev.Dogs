// Gives the box of Ctrl+K (parts/saltar.muten) to src/lib/teclado.js, which a Custom cannot import.
function mount(el, inputs, on) {
  el.style.display = "none";
  globalThis.__ddSaltar = on.abrir;
}
