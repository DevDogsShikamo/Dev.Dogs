// /manual: mounts the owner's <devdogs-manual> book (public/manual/, a dependency-free web component that works offline).
// Its three scripts load once, in order (Byte, the content, the book), from the same origin, so the CSP's
// script-src 'self' allows them. `rol` ("dueno" | "paseador" | "") filters the pages; "" shows every page.
function mount(el, inputs) {
  var tx = globalThis.__ddUtils.tx;
  el.style.cssText = "flex:1 1 auto;min-height:0;display:flex";
  var files = ["/manual/byte-buddy-face.js", "/manual/devdogs-manual-contenido.js", "/manual/devdogs-manual.js"];
  function load(i, done) {
    if (i === files.length) return done();
    if (document.querySelector('script[src="' + files[i] + '"]')) return load(i + 1, done);
    var s = document.createElement("script");
    s.src = files[i];
    s.onload = function () { load(i + 1, done); };
    s.onerror = function () { el.textContent = tx("No pudimos abrir el manual. Revisa tu conexión e intenta de nuevo."); };
    document.head.appendChild(s);
  }
  load(0, function () {
    var book = document.createElement("devdogs-manual");
    if (inputs.rol) book.setAttribute("rol", inputs.rol);
    book.style.cssText = "flex:1 1 auto;width:100%;height:100%";
    el.appendChild(book);
  });
}
