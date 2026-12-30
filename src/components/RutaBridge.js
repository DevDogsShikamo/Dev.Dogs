// Pickup stops of one outing on one day, for the route map of the business portal (owner and office).
// inputs(grupo, fecha): fecha "" = today. on(paradas) once, with a stop per dog that goes (not cancelled, not absent) and
// its pickup point when it has one; on.estado(text) when there is nobody or it failed. recogida_de refuses anyone who may not see that dog. Nothing is stored (P8).
// A failed read says so: a stop without its point would send the walker to ask for an address the business has.
function mount(el, inputs, on) {
  var tx = globalThis.__ddUtils.tx;
  el.style.display = "none";
  var U = globalThis.__ddUtils, supa = globalThis.__supa;
  var fallo = function () { if (el.isConnected) on.estado(tx("No se pudo cargar la ruta. Revisa tu conexión y vuelve a abrirla.")); };
  U.pageAll(function () {
    return supa.from("prestaciones").select("id,detalle,perros(id,nombre)")
      .eq("grupo_id", inputs.grupo).eq("fecha", inputs.fecha || U.today()).not("estado", "in", "(cancelado,no_asistio)").order("id");
  }).then(function (res) {
    if (!res || res.error) return fallo();
    var vistos = {}, paradas = [];
    (res.data || []).forEach(function (r) {
      var p = r.perros || {};
      if (!p.id || vistos[p.id]) return;
      vistos[p.id] = true;
      paradas.push({ id: p.id, nombre: p.nombre || tx("Perro"), hora: (r.detalle && r.detalle.hora) || "", lat: 0, lng: 0, nota: "", tiene: false });
    });
    // shortcut: one call per dog, fine for an outing; a RPC by group when an outing has dozens.
    return Promise.all(paradas.map(function (s) {
      return supa.rpc("recogida_de", { p_perro: s.id }).then(function (r) {
        if (r.error) throw r.error;
        var punto = (r.data || [])[0];
        if (punto) { s.lat = Number(punto.lat); s.lng = Number(punto.lng); s.nota = punto.nota || ""; s.tiene = true; }
      });
    })).then(function () {
      if (!el.isConnected) return; // closed, or another outing opened meanwhile
      paradas.sort(function (a, b) { return a.hora.localeCompare(b.hora) || a.nombre.localeCompare(b.nombre); });
      on.paradas(paradas);
      if (!paradas.length) on.estado(tx("Ningún perro sale ese día en esta salida."));
    });
  }).catch(fallo);
}
