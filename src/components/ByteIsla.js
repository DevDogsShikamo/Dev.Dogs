// Byte's island on the home. The engine is lib/isla.js (globalThis.__ddIsla: a Custom cannot import); the
// stores feed it, so this has no inputs.
function mount(el) {
  globalThis.__ddIsla(el);
}
