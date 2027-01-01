// The directory (negocios_publicos, TASK-060): inputs(q, tipo, pagina) say what to look for; the server answers eight at a time.
function mount(el, inputs, on) {
  el.style.display = "none";
  var pide = 0, espera = 0, ahora = inputs;
  function leer() {
    var mia = ++pide;
    globalThis.__supa.rpc("negocios_publicos", { p_busca: ahora.q, p_tipo: ahora.tipo, p_desde: ahora.pagina * 8 }).then(function (r) {
      if (!el.isConnected || mia !== pide) return; // an older search that answers late
      if (r.error) return on.estado("fallo");
      on.negocios(r.data.items.map(globalThis.__ddUtils.tarjetaDe));
      on.total(r.data.total);
      on.estado("listo");
    });
  }
  leer();
  window.addEventListener("dd:pagina", function () { if (el.isConnected) leer(); });
  return function (next) {
    if (!next || (next.q === ahora.q && next.tipo === ahora.tipo && next.pagina === ahora.pagina)) return;
    var escribe = next.q !== ahora.q;
    ahora = next;
    clearTimeout(espera);
    espera = setTimeout(leer, escribe ? 300 : 0);
  };
}
