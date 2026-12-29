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
// En las apps (Android: Capacitor; Windows: Tauri) no hace falta: sus archivos ya están en el dispositivo.
var enApp = window.Capacitor || window.isTauri;
if ("serviceWorker" in navigator && !enApp) {
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("/sw.js").catch(function () { /* noop */ });
  });
}

// An app opens in the portal, or in the login: the public page is for whoever does not have it yet.
if (enApp && window.location.pathname === "/") window.history.replaceState(null, "", "/app");

// The desktop program is a window, not a browser: at the end of the page the touchpad must not stretch it (WebView2, WKWebView).
if (window.isTauri) window.document.documentElement.style.overscrollBehavior = "none";

// A session that is not kept lives in its tab (src/lib/sesion.js leaves the mark): everything the app stores follows it.
try {
  var real = window.__ddLocal = window.localStorage;
  Object.defineProperty(window, "localStorage", { configurable: true, get: function () { return sessionStorage.getItem("dd_temporal") ? sessionStorage : real; } });
} catch (e) { /* storage unavailable */ }

// Finishes a purge started by authActions.ts: the previous page rewrites its in-memory state to
// localStorage while unloading, so the keys are removed again before the app boots.
try {
  if (sessionStorage.getItem("dd_purge")) {
    sessionStorage.removeItem("dd_purge");
    Object.keys(localStorage).forEach(function (k) {
      if (k.indexOf("muten:") === 0 || k.indexOf("dd:") === 0) localStorage.removeItem(k);
    });
    sessionStorage.removeItem("dd_temporal"); // last: until here localStorage is the one of the ended session
  }
} catch (e) { /* storage unavailable */ }
