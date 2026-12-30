// Bridge de AGENDA del portal EMPRESA (multi-paseador). Lee las prestaciones del negocio de 7 días (inputs.semana = weeks
// from today: 0 = today and the next 6, 1 = the 7 after…) y las agrupa en "salidas" con su paseador, sus perros y su estado.
// The home has its own three, which do not follow the week on screen: the board of today by walker (on.hoy), its card
// (on.lema) and what has nobody (on.sinAsignar). Monta 1 vez; recarga en "supa:refresh" and when the page moves the week
// (the updater returned by mount).
function mount(el, inputs, on) {
  el.style.display = "none";
  // Date helpers: single source of truth on globalThis.__ddUtils (authActions.ts).
  var U = globalThis.__ddUtils;
  var iso = U.iso, addDays = U.addDays;
  // Whole lists past the 1000-row cap (a busy week of a big business); orders end in id.
  var todas = U.pageAll;

  var DIASC = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  var MESC = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  var semana = inputs.semana || 0, vista = null, deHoy = null, reloj = 0;
  function corto(d) { return d.getDate() + " " + MESC[d.getMonth()]; }
  function minutos(h) { return (parseInt(h, 10) || 0) * 60 + (parseInt(h.slice(3, 5), 10) || 0); }
  function hhmm(m) { return U.pad(Math.floor(m / 60) % 24) + ":" + U.pad(m % 60); }
  function plural(n, uno, varios) { return n + " " + (n === 1 ? uno : varios); }
  // Estado agregado de la salida: en_curso > programado > finalizado (lo relevante arriba). Cancelled bookings
  // (the client cancelled them) do not count; a group with only cancelled bookings shows as cancelado.
  function rollup(estados) {
    if (!estados.length) return "cancelado";
    if (estados.indexOf("en_curso") >= 0) return "en_curso";
    if (estados.indexOf("programado") >= 0) return "programado";
    if (estados.length && estados.every(function (e) { return e === "finalizado" || e === "no_asistio"; })) return "finalizado";
    return "programado";
  }

  // The bookings as outings: one per hour, group, service and walker. A service that nobody has goes alone: it is assigned
  // one by one. The id does not name the walker nor the hour, so assigning or moving an outing leaves it open.
  function salidas(filas, nombres) {
    var grupos = {}, orden = [], ids = {}, perros = [];
    filas.forEach(function (r) {
      var det = r.detalle || {}, svc = r.servicios || {}, tipo = r.tipo || "paseo", cid = r.cuidador_id || "", gid = r.grupo_id || "";
      var compra = tipo === "comida" || tipo === "accesorio", hora = compra ? "" : det.hora || "08:00", solo = compra || (!gid && !cid);
      var k = [r.fecha, hora, gid || tipo + svc.nombre, cid, solo ? r.id : ""].join("|"), g = grupos[k];
      if (!g) {
        var id = [r.fecha, gid || hora + tipo + svc.nombre, solo ? r.id : ""].join("|");
        while (ids[id]) id += "'";
        ids[id] = 1;
        var ini = minutos(hora), dur = det.duracion || svc.duracion_min || 60;
        g = grupos[k] = {
          id: id, presId: r.id, fecha: r.fecha || "", grupoId: gid, hora: hora, fin: hhmm(ini + dur), horaNum: Math.floor(ini / 60), minNum: ini % 60, ini: ini, dur: dur,
          compra: compra, servicio: svc.nombre || tipo, nombre: (r.grupos && r.grupos.nombre) || svc.nombre || tipo,
          cuidadorId: cid, cuidador: cid ? (nombres[cid] || "Paseador") : "", dogs: 0, cancelados: 0, estados: [], recibido: "", entrega: "",
        };
        orden.push(g);
      }
      var p = r.perros || {};
      perros.push({ id: r.id, salida: g.id, perroId: p.id || "", nombre: p.nombre || "Perro", foto: U.perroFoto(p.id, p.foto_at), estado: r.estado || "programado" });
      if (r.estado === "cancelado") { g.cancelados += 1; return; }
      g.dogs += 1;
      // Pickup and drop-off times marked in modo paseo (paseo_marcar): the first of the outing.
      if (det.hora_recibido && !g.recibido) g.recibido = det.hora_recibido;
      if (det.hora_entrega && !g.entrega) g.entrega = det.hora_entrega;
      g.estados.push(r.estado || "programado");
    });
    orden.forEach(function (g) {
      var suyos = perros.filter(function (p) { return p.salida === g.id; });
      g.quienes = suyos.length === 1 ? suyos[0].nombre : g.dogs ? plural(g.dogs, "perro", "perros") : plural(g.cancelados, "perro", "perros");
      g.estado = rollup(g.estados);
      delete g.estados;
    });
    orden.sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.ini - b.ini || a.nombre.localeCompare(b.nombre); });
    perros.sort(function (a, b) { return a.nombre.localeCompare(b.nombre); });
    return { salidas: orden, perros: perros };
  }

  // The board of today: the hours drawn, a row per walker and where each outing goes. ANCHO = the least share of the hours a
  // block takes, so that its text is read; two that touch (same walker, same hour) go in two lanes of the row.
  var ANCHO = 0.17;
  function tablero(lista) {
    var filas = {}, orden = [], horas = [];
    var desde = Math.floor(Math.min.apply(null, lista.map(function (s) { return s.ini; })) / 60);
    var hasta = Math.ceil(Math.max.apply(null, lista.map(function (s) { return s.ini + s.dur; })) / 60);
    var ultima = Math.max.apply(null, lista.map(function (s) { return s.ini; })) / 60;
    while (hasta - desde < 6 || ultima - desde > (hasta - desde) * (1 - ANCHO)) hasta++;
    var largo = (hasta - desde) * 60;
    for (var h = desde; h < hasta; h++) horas.push({ id: String(h), h: U.pad(h % 24) + ":00" });
    var bloques = lista.map(function (s) {
      var f = filas[s.cuidadorId];
      if (!f) { f = filas[s.cuidadorId] = { id: s.cuidadorId || "nadie", nombre: s.cuidador || "Sin paseador", libre: [] }; orden.push(f); }
      var x = (s.ini - desde * 60) / largo, w = s.dur / largo, c = f.libre.findIndex(function (fin) { return fin <= x + 0.0001; });
      if (c < 0) c = f.libre.length;
      f.libre[c] = x + Math.max(w, ANCHO);
      return Object.assign({}, s, { fila: f.id, x: 100 * x, w: 100 * w, carril: c });
    });
    orden.forEach(function (f) { f.carriles = f.libre.length; delete f.libre; });
    orden.sort(function (a, b) { return (a.id === "nadie") - (b.id === "nadie") || a.nombre.localeCompare(b.nombre); });
    return { filas: orden, bloques: bloques, horas: horas, desde: desde * 60, largo: largo };
  }

  // The card of the home and the line of the hour, again each minute: they say what is out now or what goes next.
  function ahora() {
    if (!el.isConnected) return clearInterval(reloj);   // signed out: nothing of the business is written again
    if (!deHoy) return;
    var d = new Date(), m = d.getHours() * 60 + d.getMinutes(), t = deHoy.tablero;
    if (iso(d) !== deHoy.dia) { if (!semana) load(); return; }   // the day changed with the page open
    if (t) on.ahora((100 * (m - t.desde)) / t.largo);
    var curso = deHoy.lista.filter(function (s) { return s.estado === "en_curso"; }), sigue = deHoy.lista.find(function (s) { return s.estado === "programado"; });
    var uno = curso.length ? curso[0] : sigue;
    if (!uno) return on.lema("Hoy en el negocio", deHoy.lista.length ? "Terminó el trabajo de hoy" : "Hoy no hay salidas", "");
    if (curso.length > 1) {
      var quienes = curso.map(function (s) { return s.cuidador; }).filter(function (n, i, l) { return n && l.indexOf(n) === i; });
      var resto = quienes.splice(3).length;
      if (resto) quienes.push(resto + " más");
      return on.lema("En curso ahora", curso.length + (curso.every(function (s) { return s.grupoId; }) ? " salidas" : " servicios"),
        [quienes.join(", ").replace(/, ([^,]*)$/, " y $1"), plural(curso.reduce(function (n, s) { return n + s.dogs; }, 0), "perro", "perros")].filter(Boolean).join(" · "));
    }
    on.lema(curso.length ? "En curso ahora" : uno.ini < m - 10 ? "Debía empezar a las " + uno.hora : "Sigue a las " + uno.hora, uno.nombre,
      (uno.cuidador || "Sin paseador") + " · " + plural(uno.dogs, "perro", "perros"));
  }

  function load() {
    var supa = globalThis.__supa;
    if (!supa) return;
    globalThis.__ddSesion().then(function (s) {
      var neg = s.negocioId;
      if (!neg) return;
      var t0 = addDays(new Date(), 7 * semana), sem = semana; var start = iso(t0), end = iso(addDays(t0, 6)), hoy = U.today();
      var dias = [];
      for (var i = 0; i < 7; i++) { var d = addDays(t0, i); dias.push({ id: iso(d), sem: DIASC[d.getDay()], num: d.getDate(), hoy: iso(d) === hoy, count: 0 }); }
      if (sem !== vista) { vista = sem; on.lectura("agenda", ""); on.agendaDias(dias); }   // another week is not known until it answers
      on.rango(corto(t0) + " – " + corto(addDays(t0, 6)));

      // Nombres de paseadores del negocio.
      var nombres = {};
      todas(function () { return supa.from("profiles").select("id,nombre").eq("negocio_id", neg).eq("rol", "paseador").order("id"); }).then(function (pr) {
        if (!(pr && pr.error)) (pr.data || []).forEach(function (r) { nombres[r.id] = r.nombre || "Paseador"; });

        todas(function () {
          return supa.from("prestaciones")
            .select("id,estado,tipo,fecha,detalle,cuidador_id,grupo_id,servicios(nombre,duracion_min),grupos(nombre),perros(id,nombre,foto_at)")
            .eq("negocio_id", neg).gte("fecha", start).lte("fecha", end)
            .is("detalle->>mensualidad", null)   // a monthly charge of a plan is no outing
            .order("id");
        }).then(function (res) {
          if (sem !== semana) return;   // a newer week was asked meanwhile
          if (sem === 0) U.leida(on, "tablero", res);
          if (!U.leida(on, "agenda", res)) return;
          var filas = res.data || [];
          var pinta = function () {
            var g = salidas(filas, nombres);
            dias.forEach(function (d) { d.count = g.salidas.filter(function (s) { return s.fecha === d.id && !s.compra; }).length; });
            on.agendaDias(dias.slice());
            on.agendaPerros(g.perros);
            on.agenda(g.salidas);
            if (sem) return;
            var lista = g.salidas.filter(function (s) { return s.fecha === hoy && !s.compra; });
            var t = lista.length ? tablero(lista) : null;
            deHoy = { dia: hoy, lista: lista, tablero: t };
            on.hoy(t ? t.filas : [], t ? t.bloques : [], t ? t.horas : []);
            ahora();
          };
          pinta();
          // The photos arrive after the list (EmpresaBridge asks for the same ones): shown again once they are cached.
          U.perroFotos(filas.map(function (r) { return r.perros; })).then(function (n) { if (n && sem === semana) pinta(); });
        });
      });

      // What nobody has, from today on: the services one by one and each outing once, on its next day.
      todas(function () {
        return supa.from("prestaciones").select("id,fecha,detalle,tipo,grupo_id,perros(nombre),servicios(nombre),grupos(nombre)")
          .eq("negocio_id", neg).is("cuidador_id", null).eq("estado", "programado")
          .gte("fecha", hoy).not("tipo", "in", "(comida,accesorio)").order("fecha").order("id");
      }).then(function (res) {
        if (!U.leida(on, "sinAsignar", res)) return;
        var por = {}, lista = [];
        (res.data || []).forEach(function (r) {
          var gid = r.grupo_id || "", perro = (r.perros && r.perros.nombre) || "Perro", v = por[gid];
          if (gid && v) { if (v.fecha === r.fecha) { v.n += 1; v.perro = v.n + " perros"; } return; }
          v = { id: gid || r.id, grupoId: gid, fecha: r.fecha || "", hora: (r.detalle && r.detalle.hora) || "", nombre: (r.grupos && r.grupos.nombre) || (r.servicios && r.servicios.nombre) || r.tipo || "", perro: perro, n: 1 };
          if (gid) por[gid] = v;
          lista.push(v);
        });
        lista.sort(function (a, b) { return (a.fecha + a.hora).localeCompare(b.fecha + b.hora); });
        on.sinAsignar(lista);
      });
    });
  }

  load();
  window.addEventListener("supa:refresh", load);
  reloj = setInterval(ahora, 60000);
  return function (next) {
    var n = (next && next.semana) || 0;
    if (n !== semana) { semana = n; load(); }
  };
}
