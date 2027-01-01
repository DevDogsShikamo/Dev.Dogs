// Reads the history and the payments of an account for cuenta.store (docs/sdd/TASK-058.md, E-1 to E-5). inputs:
//   pide     = what is on screen, "vista|dog ids|page", "" = nothing
//   perros   = the dogs of the record that is open: both are read as it opens, before they are touched
//   finanzas = whether its payments are read too
// It reads three pages at a time and keeps them in memory (never in the device), so a part that was read is drawn at once,
// and read again behind it when it is older than ten seconds: what others change (a walk that ends) sends no notice here.
// RLS decides: the walker of a company gets the walks they did, and nobody without finances a price.
function mount(el, inputs, on) {
  var U = globalThis.__ddUtils, tx = U.tx, POR = 8, BLOQUE = 24, VALE = 10000;
  el.style.display = "none";
  // shortcut: "vista|dog ids|block" -> { n, filas, leido, vuelo }, some 10 KB for each record opened; a limit when somebody opens thousands without leaving.
  var pide = "", perros = "", finanzas, memoria = new Map();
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
  function lee(clave) {
    var supa = globalThis.__supa, x = memoria.get(clave);
    if (!x) memoria.set(clave, x = {});
    if (Date.now() - x.leido < VALE || x.vuelo || !supa) return x;
    var partes = clave.split("|"), ids = partes[1].split(" "), desde = partes[2] * BLOQUE, vuelo = x.vuelo = {};
    var q = partes[0] === "pagos"
      ? supa.from("cobros").select("precio_aplicado,cobrable,confirmado_at,prestaciones!inner(id,fecha,tipo,estado,detalle,perro_id,perros(nombre),servicios(nombre))", { count: "exact" })
        .eq("cobrado", true).in("prestaciones.perro_id", ids).order("confirmado_at", { ascending: false, nullsFirst: false }).order("prestacion_id")
      : supa.from("prestaciones").select("id,fecha,tipo,estado,detalle,perros(nombre),servicios(nombre),profiles!cuidador_id(nombre),cobros(precio_aplicado,cobrable)", { count: "exact" })
        .in("perro_id", ids).lte("fecha", U.today()).order("fecha", { ascending: false }).order("id");
    q.range(desde, desde + BLOQUE - 1).then(function (r) {
      if (x.vuelo !== vuelo) return; // something changed while it came: it was asked again
      x.vuelo = null;
      if (!r.error) {
        x.leido = Date.now();
        x.n = r.count || 0;
        x.filas = r.data.map(function (c) { return partes[0] === "pagos" ? fila(c.prestaciones, c) : fila(c, c.cobros); });
      }
      if (!pide || clave !== bloque(0)) return; // read ahead: nobody is looking at it
      if (r.error) on.fallar(pide); else pinta();
    });
    return x;
  }
  // The block of the page on screen, or of the ones after it.
  function bloque(mas) { var p = pide.split("|"); return p[0] + "|" + p[1] + "|" + Math.floor((+p[2] + mas) * POR / BLOQUE); }
  function pinta() {
    if (!pide) return;
    var x = lee(bloque(0)), desde = pide.split("|")[2] * POR;
    if (!x.filas) return;
    on.llegar(pide, x.n, x.filas.slice(desde % BLOQUE, desde % BLOQUE + POR));
    if (desde + POR < x.n) lee(bloque(1));
  }
  function abre() {
    if (!perros) return;
    lee("historial|" + perros + "|0");
    if (finanzas) lee("pagos|" + perros + "|0");
  }
  function cambia(sig) {
    if (sig.finanzas !== finanzas) { finanzas = sig.finanzas; memoria.clear(); perros = ""; } // no price stays with who no longer sees them
    if (sig.perros !== perros) { perros = sig.perros; abre(); }
    if (sig.pide !== pide) { pide = sig.pide; pinta(); }
  }
  function cambio() {
    if (!el.isConnected) return memoria.clear(); // signed out
    // What was read stays on screen until the new one comes.
    memoria.forEach(function (x) { x.leido = 0; x.vuelo = null; });
    abre();
    pinta();
  }
  window.addEventListener("supa:refresh", cambio);
  window.addEventListener("cuenta:refresh", cambio); // a charge was marked (data.ts)
  cambia(inputs);
  return cambia;
}
