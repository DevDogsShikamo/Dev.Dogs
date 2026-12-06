// Gyroscopic sensor of the verification page (no UI). Reports the tilt as a number from -1 (left) to 1 (right), at most
// once per animation frame and rounded (a slight perspective turn), and which way it leans, "l", "c" or "r" (which of
// the three drawings shows). Phone: deviceorientation gamma (30 degrees = full tilt). Computer: the mouse across the window.
// With prefers-reduced-motion it never moves. Installed once per page load; a later mount only swaps the callbacks.
// iOS only sends deviceorientation after DeviceOrientationEvent.requestPermission() (src/lib/inclinacion.ts, from a tap).
function mount(el, inputs, on) {
  el.style.display = "none";
  var s = globalThis.__ddInclinacion;
  if (s) { s.on = on; return; }
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  s = globalThis.__ddInclinacion = { on: on, t: 0, sent: 0, vista: "c", tilt: false, raf: 0 };
  function flush() {
    s.raf = 0;
    if (s.t !== s.sent) { s.sent = s.t; s.on.tilt(s.t); }
    var v = s.t < -0.35 ? "l" : s.t > 0.35 ? "r" : "c";
    if (v !== s.vista) { s.vista = v; s.on.vista(v); }
  }
  function set(x) {
    s.t = Math.round(Math.max(-1, Math.min(1, x)) * 20) / 20;
    if (!s.raf) s.raf = requestAnimationFrame(flush);
  }
  window.addEventListener("deviceorientation", function (e) {
    if (e.gamma == null) return;
    s.tilt = true;
    set(e.gamma / 30);
  });
  window.addEventListener("pointermove", function (e) {
    if (s.tilt || e.pointerType !== "mouse") return;
    set((e.clientX / window.innerWidth) * 2 - 1);
  });
}
