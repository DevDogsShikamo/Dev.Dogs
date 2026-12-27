// Byte's island on the home. The engine is lib/isla.js (globalThis.__ddIsla: a Custom cannot import), which draws the
// same island in the floating window; the stores feed it, so this has no inputs.
function mount(el) {
  globalThis.__ddIsla(el);
}
