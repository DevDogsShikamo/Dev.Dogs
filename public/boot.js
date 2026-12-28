// Boot scripts that used to be inline in index.html (the CSP allows script-src 'self' only).

// Silencia el warning BENIGNO de ResizeObserver (los Charts nativos lo disparan);
// el overlay de error de dev de Muten lo trataba como fatal. Capturing + temprano.
window.addEventListener("error", function (e) {
  if (e && e.message && e.message.indexOf("ResizeObserver loop") !== -1) {
    e.stopImmediatePropagation();
    e.preventDefault();
  }
}, true);

// PWA: registra el Service Worker (usar sin conexión). network-first, seguro para dev.
// En la app de Android no hace falta: sus archivos ya están en el teléfono.
if ("serviceWorker" in navigator && !window.Capacitor) {
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("/sw.js").catch(function () { /* noop */ });
  });
}

// The phone app opens in the portal, or in the login: the public page is for whoever does not have it yet.
if (window.Capacitor && window.location.pathname === "/") window.history.replaceState(null, "", "/app");

// Finishes a purge started by authActions.ts: the previous page rewrites its in-memory state to
// localStorage while unloading, so the keys are removed again before the app boots.
try {
  if (sessionStorage.getItem("dd_purge")) {
    sessionStorage.removeItem("dd_purge");
    Object.keys(localStorage).forEach(function (k) {
      if (k.indexOf("muten:") === 0 || k.indexOf("dd:") === 0) localStorage.removeItem(k);
    });
  }
} catch (e) { /* storage unavailable */ }
