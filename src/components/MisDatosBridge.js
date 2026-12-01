// /mis-datos: reads the signed-in user's own data from mis_datos_exportar() (the same JSON the download
// returns) and re-reads on "supa:refresh" (after a correction or a new request). Dates are shown in
// Bogota time; vence_at is a plain date, so it is pinned to noon there before formatting.
function mount(el, inputs, on) {
  el.style.display = "none";
  function dia(v) {
    return v ? new Date(v).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota" }) : "";
  }
  function load() {
    var supa = globalThis.__supa;
    if (!supa) return;
    Promise.all([supa.rpc("mis_datos_exportar"), supa.rpc("mi_identidad")]).then(function (res) {
      var r = res[0], idn = (res[1] && res[1].data) || {};
      if (!r || r.error || !r.data) return;
      var d = r.data, p = d.perfil || {}, n = d.negocio || {};
      // doc is "" for an account without a document (created before it was asked): verificacion is then sin_documento.
      // verificacion stays "" only when mi_identidad failed, so a network error never closes the portals.
      var ver = res[1] && !res[1].error ? (idn.verificacion || "sin_documento") : "";
      on.perfil({ nombre: p.nombre || "", email: (d.cuenta && d.cuenta.email) || "", telefono: d.telefono || "", rol: p.rol || "", negocio: n.nombre || "",
        doc: idn.doc_tipo ? idn.doc_tipo + " " + idn.doc_numero : "", verificacion: ver });
      on.solicitudes((d.solicitudes || []).slice().reverse().map(function (s) {
        return { tipo: s.tipo, estado: s.estado, fecha: dia(s.creada_at), vence: dia(s.vence_at + "T12:00:00-05:00"), respuesta: s.respuesta || "" };
      }));
    });
  }
  load();
  window.addEventListener("supa:refresh", load);
}
