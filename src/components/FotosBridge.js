// The photos of the accounts this person may see (docs/sdd/TASK-059.md): its own, the logo and the products of its business
// (TASK-060; shortcut: all of them when the portal opens, until a catalogue has hundreds) and, for the owner, those of its people. The letters are on screen already, so a read that fails changes nothing.
// shortcut: it downloads all of them (256 px, about 15 KB each) when the portal opens; ask only for the rows on screen when
// a business passes some hundreds of clients with a photo.
function mount(el, inputs, on) {
  el.style.display = "none";
  function load() {
    var U = globalThis.__ddUtils, supa = globalThis.__supa;
    globalThis.__ddSesion().then(function (s) {
      if (!s.negocioId) return;
      return Promise.all([
        U.pageAll(function () { return supa.from("profiles").select("id,perfil_fotos!inner(foto_at)").eq("negocio_id", s.negocioId).order("id"); }),
        supa.from("negocios").select("id,logo_at").eq("id", s.negocioId),
        U.pageAll(function () { return supa.from("servicios").select("id,foto_at").eq("negocio_id", s.negocioId).eq("activo", true).not("foto_at", "is", null).order("id"); })
      ]).then(function (r) {
        if (r.some(function (x) { return x.error; })) return;
        var gente = r[0].data.map(function (p) { return { id: p.id, foto_at: p.perfil_fotos.foto_at }; });
        var logo = r[1].data.map(function (n) { return { id: n.id, foto_at: n.logo_at }; });
        function emitir() {
          if (el.isConnected) on.fotos(gente.concat(logo, r[2].data).map(function (f) { return { id: f.id, url: U.perroFoto(f.id, f.foto_at) }; }).filter(function (f) { return f.url; }));
        }
        emitir();
        [[logo, "n"], [gente, "u"], [r[2].data, "s"]].forEach(function (g) { U.perroFotos(g[0], g[1]).then(function (n) { if (n) emitir(); }); });
      });
    });
  }
  load();
  window.addEventListener("supa:refresh", function () { if (el.isConnected) load(); });
}
