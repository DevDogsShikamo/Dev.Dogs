// Byte's island of the business portal (lib/isla.js): the outings of the whole business not started yet, today and tomorrow.
// Its own read: the agenda counts dogs without naming them, and may be showing another week. Nothing is stored (P8).
function mount(el, inputs, on) {
  var tx = globalThis.__ddUtils.tx;
  el.style.display = "none";
  var U = globalThis.__ddUtils;
  function load() {
    globalThis.__ddSesion().then(function (s) {
      if (!s.negocioId) return;
      var hoy = new Date();
      return U.pageAll(function () {
        return globalThis.__supa.from("prestaciones").select("fecha,estado,tipo,detalle,perros(id,nombre)")
          .eq("negocio_id", s.negocioId).eq("estado", "programado").gte("fecha", U.iso(hoy)).lte("fecha", U.iso(U.addDays(hoy, 1)))
          .order("fecha").order("id");
      }).then(function (res) {
        if (!res || res.error) return; // no signal: the island keeps what it had
        on.salidas((res.data || []).map(function (r) {
          var d = r.detalle || {}, p = r.perros || {};
          return { fecha: r.fecha, hora: d.hora || "", tipo: r.tipo, estado: r.estado, perro: p.nombre || tx("Perro"), perroId: p.id || "", mensual: !!d.mensualidad };
        }));
      });
    }).catch(function () { /* the next refresh tries again */ });
  }
  load();
  window.addEventListener("supa:refresh", load);
  window.addEventListener("isla:refresh", load); // before a notice
}
