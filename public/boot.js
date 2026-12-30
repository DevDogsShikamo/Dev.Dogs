// Boot scripts that used to be inline in index.html (the CSP allows script-src 'self' only).

// Silencia el warning BENIGNO de ResizeObserver (los Charts nativos lo disparan);
// el overlay de error de dev de Muten lo trataba como fatal. Capturing + temprano.
window.addEventListener("error", function (e) {
  if (e && e.message && e.message.indexOf("ResizeObserver loop") !== -1) {
    e.stopImmediatePropagation();
    e.preventDefault();
  }
}, true);

// The language and the size of the letters, before anything is drawn (docs/sdd/TASK-050.md, TASK-052.md): what the person chose on this
// device; the first time, the language of the device. Only from these lists: what is stored never makes an address by itself.
(function () {
  var idiomas = ["es", "en", "pt", "fr"], letras = ["grande", "muy-grande"], idioma, letra;
  try { idioma = localStorage.getItem("dd_idioma"); letra = localStorage.getItem("dd_letra"); } catch (e) { /* storage unavailable */ }
  if (idiomas.indexOf(idioma) < 0) {
    idioma = "es";
    (navigator.languages || []).some(function (l) { var i = idiomas.indexOf(l.slice(0, 2).toLowerCase()); if (i >= 0) idioma = idiomas[i]; return i >= 0; });
  }
  if (letras.indexOf(letra) >= 0) document.documentElement.dataset.letra = letra;
  window.__ddIdioma = idioma;
  // Spanish is what the app is written in. Any other is a file that has to be here before the app: if it is not read, Spanish.
  if (idioma !== "es") document.write('<script src="/idiomas/' + idioma + '.js"><\/script>');
})();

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

// The start screen (#boot in index.html) covers the page until it is drawn with its data: a second at least, six at most
// (the page already says what it could not read). SupaAuthForm asks for it again after signing in.
var consejos = [];
if (enApp) consejos = [function (tx) { return tx("Byte te avisa 15 minutos antes del paseo."); }];
if (window.Capacitor) consejos.push(function (tx) { return tx("Pon a Byte en tu pantalla de inicio."); });
if (window.isTauri) consejos.push(function (tx) { return tx("%1 K te lleva a cualquier sección.").replace("%1", /Mac/.test(navigator.platform) ? "Cmd" : "Ctrl"); }, function (tx) { return tx("Con Esc cierras lo que esté encima."); });
var mirando;
window.__ddCarga = function () {
  var desde = performance.now(), consejo = consejos[Math.floor(Math.random() * consejos.length)];
  function tx(clave) { return (window.__ddTextos || {})[clave] || clave; }
  function mirar() {
    var boot = document.getElementById("boot"); // not there the first time: this runs in the head
    if (!boot) return;
    var va = performance.now() - desde, pagina = document.querySelector(".muten-outlet > *");
    var leyendo = document.querySelector(".muten-outlet .skel-col:not(.ui-pieza *)"); // the catalogue shows one as a sample
    var clase = va < 1000 || ((!pagina || leyendo) && va < 6000) ? "" : pagina ? "listo" : "fallo";
    if (clase === "listo") clearInterval(mirando);
    boot.className = clase;
    var linea = boot.querySelector("p"), texto = clase === "fallo" ? tx("Está tardando más de lo normal. Revisa tu conexión.") : consejo ? consejo(tx) : "";
    if (linea.textContent !== texto) linea.textContent = texto; // written again, a screen reader says it again
    boot.querySelector("button").textContent = tx("Reintentar");
    boot.querySelector("button").onclick = function () { window.location.reload(); };
  }
  clearInterval(mirando);
  mirando = setInterval(mirar, 50);
  mirar();
};
if (window.document && window.document.getElementById) window.__ddCarga();

// The desktop program is a window, not a browser: at the end of the page the touchpad must not stretch it (WebView2, WKWebView).
if (window.isTauri) {
  window.document.documentElement.style.overscrollBehavior = "none";
  window.document.documentElement.className = "programa"; // its bar and what goes under it: styles.css
}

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
