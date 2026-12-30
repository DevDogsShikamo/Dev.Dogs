// /mis-datos: reads the signed-in user's own data from mis_datos_exportar() (the same JSON the download
// returns) and re-reads on "supa:refresh" (after a correction or a new request). Dates are shown in
// Bogota time; vence_at is a plain date, so it is pinned to noon there before formatting.
function mount(el, inputs, on) {
  el.style.display = "none";
  function dia(v) {
    return v ? new Date(v).toLocaleDateString(globalThis.__ddUtils.local, { day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota" }) : "";
  }
  on.lectura("misdatos", ""); on.lectura("pendientes", "");   // kept in the page: not known each time it opens
  function load() {
    var U = globalThis.__ddUtils, supa = globalThis.__supa;
    if (!supa) return;
    Promise.all([supa.rpc("mis_datos_exportar"), supa.rpc("mi_identidad")]).then(function (res) {
      var r = res[0], idn = (res[1] && res[1].data) || {};
      if (!U.leida(on, "misdatos", r && r.data ? r : null)) return;
      var d = r.data, p = d.perfil || {}, n = d.negocio || {};
      // doc is "" for an account without a document (created before it was asked): verificacion is then sin_documento.
      // verificacion stays "" only when mi_identidad failed, so a network error never closes the portals.
      var ver = res[1] && !res[1].error ? (idn.verificacion || "sin_documento") : "";
      globalThis.__ddVerificacion = ver;
      on.perfil({ nombre: p.nombre || "", email: (d.cuenta && d.cuenta.email) || "", telefono: d.telefono || "", rol: p.rol || "", negocio: n.nombre || "",
        doc: idn.doc_tipo ? idn.doc_tipo + " " + idn.doc_numero : "", verificacion: ver, facial: idn.facial === true ? "si" : idn.facial === false ? "no" : "" });
      if (on.solicitudes) on.solicitudes((d.solicitudes || []).slice().reverse().map(function (s) {
        return { tipo: s.tipo, estado: s.estado, fecha: dia(s.creada_at), vence: dia(s.vence_at + "T12:00:00-05:00"), respuesta: s.respuesta || "" };
      }));
    });
    // What is left before the account can be deleted (cuenta_pendientes): the Mis datos checklist.
    if (on.pendientes) supa.rpc("cuenta_pendientes").then(function (r) {
      if (!U.leida(on, "pendientes", r && r.data ? r : null)) return;
      var c = r.data, deuda = c.deuda || {};
      on.pendientes({ congelada: !!c.congelada, dueno: !!c.dueno, deudaN: deuda.n || 0, deudaTotal: deuda.total || 0, enCurso: !!c.en_curso, asignados: c.asignados || 0 });
      on.paseosP((c.paseos || []).map(function (p) { return { id: p.id, fecha: dia(p.fecha + "T12:00:00-05:00"), perro: p.perro || "", servicio: p.servicio || "", cancelable: !!p.cancelable }; }));
      on.salidasP((c.salidas || []).map(function (s) { return { grupo: s.grupo, perroId: s.perro_id, perro: s.perro || "", salida: s.salida || "", hora: s.hora || "" }; }));
      on.planesP((c.planes || []).map(function (p) { return { id: p.id, perro: p.perro || "", servicio: p.servicio || "", hasta: dia(p.hasta + "T12:00:00-05:00") }; }));
    });
  }
  load();
  window.addEventListener("supa:refresh", function () { if (el.isConnected) load(); });
  // Back from Didit the webhook may not have arrived yet: while the state is en_proceso, re-read every 4 s for up to
  // 3 minutes, so the approval opens the portal without a click. In the phone app this page stays open behind Didit's,
  // so coming back to it reads again and starts those 3 minutes over.
  var tries = 0;
  var poll = setInterval(function () {
    if (!el.isConnected) return clearInterval(poll);
    if (++tries <= 45 && globalThis.__ddVerificacion === "en_proceso") load();
  }, 4000);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden || !el.isConnected) return;
    tries = 0;
    load();
  });
}
