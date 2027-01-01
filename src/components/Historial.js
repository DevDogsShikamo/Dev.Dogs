// The arrows of the program's bar (src/lib/barra.js): tells it the section on screen, and opens the one it says.
function mount(el, inputs, on) {
  el.style.display = "none";
  return globalThis.__ddPasos && globalThis.__ddPasos(el, inputs, on);
}
