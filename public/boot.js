// Boot scripts that used to be inline in index.html (the CSP allows script-src 'self' only).

// Silencia el warning BENIGNO de ResizeObserver (los Charts nativos lo disparan);
// el overlay de error de dev de Muten lo trataba como fatal. Capturing + temprano.
window.addEventListener("error", function (e) {
  if (e && e.message && e.message.indexOf("ResizeObserver loop") !== -1) {
    e.stopImmediatePropagation();
    e.preventDefault();
  }
}, true);

// Las apps (Android: Capacitor; Windows: Tauri) ya tienen sus archivos en el dispositivo.
var enApp = window.Capacitor || window.isTauri;

// The language and the size of the letters, before anything is drawn (docs/sdd/TASK-050.md, TASK-052.md): what the person chose on this
// device; the first time, the language of the device. Only from these lists: what is stored never makes an address by itself.
var andando = false; // the app has started: from here no text changes
(function () {
  var idiomas = ["es", "en", "pt", "fr", "de", "ja", "ko"], letras = ["grande", "muy-grande"], almacen, idioma, letra;
  try { almacen = localStorage; idioma = almacen.getItem("dd_idioma"); letra = almacen.getItem("dd_letra"); } catch (e) { /* storage unavailable */ }
  if (idiomas.indexOf(idioma) < 0) {
    idioma = "es";
    (navigator.languages || []).some(function (l) { var i = idiomas.indexOf(l.slice(0, 2).toLowerCase()); if (i >= 0) idioma = idiomas[i]; return i >= 0; });
  }
  if (letras.indexOf(letra) >= 0) document.documentElement.dataset.letra = letra;
  window.__ddIdioma = idioma;

  // Spanish is what the app is written in. The texts of any other are a file of the site (docs/sdd/TASK-054.md): data, never code. It is asked
  // for once and stays on the device; again when the app is updated (the mark of scripts/csp-inject.mjs) and once a day, for the corrections.
  var marca = document.querySelector('meta[name="dd-textos"]'), version = marca ? marca.content : "", hoy = new Date().toDateString();
  var sitio = enApp && marca && marca.dataset.web || ""; // the packages do not carry the files
  function guardado(id) {
    try { var g = JSON.parse(almacen.getItem("dd_textos")); return g.id === id && g.textos instanceof Object ? g : null; } catch (e) { return null; }
  }
  function datos(s) { return (s.match(/%\d/g) || []).sort().join(); }
  function bajar(id) {
    var corte = new AbortController();
    setTimeout(function () { corte.abort(); }, 20000);
    return fetch(sitio + "/idiomas/" + id + ".json", { cache: "no-cache", credentials: "omit", signal: corte.signal }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (llega) {
      // Some pieces put a text in HTML: one with a tag or a quote, or without the data of its key, stays in Spanish.
      var buenos = Object.keys(llega).filter(function (k) { return typeof llega[k] === "string" && !/[<>"\\]/.test(llega[k]) && datos(llega[k]) === datos(k); });
      if (!buenos.length) throw new Error("no texts");
      var g = guardado(id), textos = g && g.version === version ? g.textos : {}; // an app that is not updated keeps the texts that the site no longer has
      buenos.forEach(function (k) { textos[k] = llega[k]; });
      try { almacen.setItem("dd_textos", JSON.stringify({ id: id, version: version, dia: hoy, textos: textos })); } catch (e) { /* full: asked for again the next time */ }
      return textos;
    });
  }
  // For the window "Idioma y letra": what is already here is not asked for again.
  window.__ddTraer = function (id) {
    var g = guardado(id);
    return g && g.version === version ? Promise.resolve() : idiomas.indexOf(id) > 0 ? bajar(id) : Promise.reject(new Error(id));
  };

  var g = idioma === "es" ? null : guardado(idioma), listo = Promise.resolve();
  if (g) window.__ddTextos = g.textos;
  if (idioma !== "es" && !(g && g.version === version)) {
    listo = Promise.race([
      bajar(idioma).then(function (t) { if (!andando) window.__ddTextos = t; }),
      new Promise(function (r) { setTimeout(r, 5000); }),
    ]).catch(function () { /* with what was here, or in Spanish */ });
  } else if (g && (g.dia !== hoy || !version)) window.addEventListener("load", function () { bajar(idioma).catch(function () { /* tomorrow */ }); });
  document.addEventListener("DOMContentLoaded", function () {
    listo.then(function () {
      andando = true;
      var app = document.getElementById("dd-app"); // left by scripts/csp-inject.mjs; muten dev starts the app by itself
      if (app) {
        var s = document.createElement("script");
        s.type = "module";
        s.src = app.href;
        document.body.append(s);
      } else if (idioma !== "es" && !g && guardado(idioma)) location.reload();
    });
  });
})();

// PWA: registra el Service Worker (usar sin conexión). network-first, seguro para dev.
// En las apps no hace falta.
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
    var linea = boot.querySelector("p"), texto = clase === "fallo" ? tx("Está tardando más de lo normal. Revisa tu conexión.") : consejo && andando ? consejo(tx) : "";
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
