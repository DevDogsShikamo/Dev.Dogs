// Feeds confirmacion.store from the "dd:confirmar" events of src/lib/confirmar.ts. Headless, mounted in each
// page that asks for a code because the shell's Customs do not mount. No return (a mount return is an updater, not a cleanup).
function mount(el, inputs, on) {
  el.style.display = "none";
  if (globalThis.__ddConfirmar) { globalThis.__ddConfirmar.on = on; return; }
  var w = globalThis.__ddConfirmar = { on: on };
  window.addEventListener("dd:confirmar", function (e) {
    var d = (e && e.detail) || {};
    var o = w.on;
    if (d.motivo !== undefined && o.motivo) o.motivo(d.motivo);
    if (d.error !== undefined && o.error) o.error(d.error);
    if (d.enviando !== undefined && o.enviando) o.enviando(d.enviando);
    if (d.abierto !== undefined && o.abierto) o.abierto(d.abierto);
  });
}
