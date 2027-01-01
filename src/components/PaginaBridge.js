// The public page the owner edits (negocio_paginas, TASK-060), for pagina.store. It reads again only when it was saved or
// when it could not be read: what is being typed is left alone.
function mount(el, inputs, on) {
  el.style.display = "none";
  var U = globalThis.__ddUtils, leida = false;
  on.lectura("pagina", "");
  function leer() {
    globalThis.__ddSesion().then(function (s) {
      if (!s.negocioId) return;
      return globalThis.__supa.from("negocios").select("slug,negocio_paginas(publicada,titular,frase,presentacion,ciudad,direccion,whatsapp,instagram)").eq("id", s.negocioId).single().then(function (r) {
        if (!el.isConnected || !U.leida(on, "pagina", r)) return;
        leida = true;
        var p = r.data.negocio_paginas;
        on.cargado([Object.assign({ publicada: false, titular: "", frase: "", presentacion: "", ciudad: "", direccion: "", whatsapp: "", instagram: "" }, p, { slug: (p && r.data.slug) || "" })]);
      });
    });
  }
  leer();
  window.addEventListener("dd:pagina", function () { if (el.isConnected) leer(); });
  window.addEventListener("supa:refresh", function () { if (el.isConnected && !leida) leer(); });
}
