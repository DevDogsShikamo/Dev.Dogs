// Service Worker de DevDogs — hace la app usable sin conexión (PWA).
// Estrategia:
//   • Supabase (API/realtime) y Worker de fotos → SIEMPRE red. Los DATOS ya se cachean por los stores
//     con `persist` (SWR en localStorage); no duplicamos acá.
//   • Shell + assets same-origin (HTML/JS/CSS/imágenes/fuentes en /fonts/) → network-first: online trae
//     lo fresco (seguro para el HMR de `muten dev`), y si NO hay red cae al cache →
//     la app arranca y navega offline (lo que se haya visitado online queda cacheado).
//     With a signal that neither answers nor fails, the copy after 4 seconds (docs/sdd/TASK-056.md).
//   • Files named by their content (boot-85A84FC0.css) → the copy: they never change.
//   • Escrituras (no-GET) → nunca se tocan (van directo a la red / a la cola offline).
const CACHE = "devdogs-v2";

// While a new version is being published, the site answers the page (200) for a file it does not have yet.
function esPagina(res) { return ((res && res.headers.get("content-type")) || "").indexOf("text/html") === 0; }

self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); })
      // Pages used to be kept by their whole address, also the one of an invitation with its code.
      .then(function () { return caches.open(CACHE); })
      .then(function (c) { return c.keys().then(function (ks) { return Promise.all(ks.map(function (k) {
        var u = new URL(k.url);
        return c.match(k).then(function (r) { if (u.search || (u.pathname !== "/index.html" && esPagina(r))) return c.delete(k); });
      })); }); })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return; // escrituras: no las tocamos
  if ((req.headers.get("accept") || "").indexOf("text/event-stream") !== -1) return; // una conexión viva no se copia: no termina nunca
  var url;
  try { url = new URL(req.url); } catch (err) { return; }

  // API / realtime de Supabase → siempre red (datos vía persist).
  if (url.hostname.indexOf("supabase.co") !== -1) return;

  // Worker de fotos (requests con bearer, privadas): nunca se interceptan ni se cachean.
  // Si el Worker pasa a un dominio propio, agregar ese host aquí.
  if (url.hostname.indexOf("devdogs-fotos") === 0) return;

  // Every route serves the same page: one copy, and never its address, which may carry a code.
  var clave = req.mode === "navigate" ? "/index.html" : req;
  e.respondWith(caches.match(clave).then(function (copia) {
    if (copia && /-[A-Z0-9]{8}\.(js|css)$/.test(url.pathname)) return copia;
    var red = fetch(req).then(function (res) {
      if (res.status !== 200 || url.origin !== self.location.origin || (clave === req && esPagina(res))) return res;
      var otra = res.clone();
      e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(clave, otra); }).catch(function () { /* no room */ }));
      return res;
    });
    if (!copia) return red;
    e.waitUntil(red.catch(function () { /* offline */ })); // what arrives late is for the next time
    return Promise.race([red.catch(function () { return copia; }), new Promise(function (ok) { setTimeout(ok, 4000, copia); })]);
  }));
});
