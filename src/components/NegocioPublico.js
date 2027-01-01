// The public page of a business (negocio_publico, TASK-060), for anybody, also without a session. inputs(slug) says which.
// estado: "listo", "no" (there is no such page, or it was taken down) or "fallo".
function mount(el, inputs, on) {
  el.style.display = "none";
  function leer() {
    globalThis.__supa.rpc("negocio_publico", { p_slug: inputs.slug }).then(function (r) {
      if (!el.isConnected) return;
      if (r.error) return on.estado("fallo");
      if (!r.data) return on.estado("no");
      var p = globalThis.__ddUtils.paginaDe(r.data);
      return globalThis.__ddUtils.medir(p.negocio[0].titular).then(function (m) {
        if (!el.isConnected) return;
        Object.assign(p.negocio[0], m);
        ["palabras", "zonas", "servicios", "productos", "resenas", "politicas", "negocio"].forEach(function (k) { on[k](p[k]); });
        on.estado("listo");
      });
    });
  }
  leer();
  window.addEventListener("dd:pagina", function () { if (el.isConnected) leer(); }); // "Reintentar"
}
