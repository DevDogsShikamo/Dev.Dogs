// Reads the history or the payments of an account, eight rows at a time and counted by the server (cuenta.store,
// docs/sdd/TASK-058.md). inputs.pide = "vista|dog ids|page", "" = nothing. RLS decides: the walker of a company gets the
// walks they did, and nobody without finances a price. Each answer carries what it was asked, so a late one is not drawn.
function mount(el, inputs, on) {
  var U = globalThis.__ddUtils, tx = U.tx, POR = 8;
  el.style.display = "none";
  var pide = "";
  function servicio(p) {
    var s = (p.servicios && p.servicios.nombre) || p.tipo || "", m = p.detalle && p.detalle.mensualidad;
    return m ? tx("Mensualidad %1 · %2", s, U.mesLabel(m)) : s;
  }
  function fila(p, c) {
    return {
      id: p.id, fecha: p.fecha || "", servicio: servicio(p), perro: (p.perros && p.perros.nombre) || "", quien: (p.profiles && p.profiles.nombre) || "",
      estado: p.estado || "", monto: c && c.cobrable !== false ? c.precio_aplicado || 0 : 0, pago: c && c.confirmado_at ? U.iso(new Date(c.confirmado_at)) : ""
    };
  }
  function load() {
    var supa = globalThis.__supa, de = pide;
    if (!supa || !de) return;
    var partes = de.split("|"), perros = partes[1].split(" "), desde = partes[2] * POR;
    var q = partes[0] === "pagos"
      ? supa.from("cobros").select("precio_aplicado,cobrable,confirmado_at,prestaciones!inner(id,fecha,tipo,estado,detalle,perro_id,perros(nombre),servicios(nombre))", { count: "exact" })
        .eq("cobrado", true).in("prestaciones.perro_id", perros).order("confirmado_at", { ascending: false, nullsFirst: false }).order("prestacion_id")
      : supa.from("prestaciones").select("id,fecha,tipo,estado,detalle,perros(nombre),servicios(nombre),profiles!cuidador_id(nombre),cobros(precio_aplicado,cobrable)", { count: "exact" })
        .in("perro_id", perros).lte("fecha", U.today()).order("fecha", { ascending: false }).order("id");
    q.range(desde, desde + POR - 1).then(function (r) {
      if (r.error) return on.fallar(de);
      on.llegar(de, r.count || 0, r.data.map(function (x) { return partes[0] === "pagos" ? fila(x.prestaciones, x) : fila(x, x.cobros); }));
    });
  }
  window.addEventListener("supa:refresh", load);
  return function (next) { if (next.pide !== pide) { pide = next.pide; load(); } };
}
