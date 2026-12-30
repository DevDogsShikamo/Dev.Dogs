// Read + layout bridge for the Agenda weekly scheduler.
// Nav (anchor / view / sel) arrives via the "cal:nav" window event that the calendario
// store re-emits on every change (and is cached on globalThis.__calNav for late mounts).
// It computes the calendar structure (mini-month, day columns, month grid, header labels)
// and queries public.prestaciones for the visible date range (RLS also scopes to cuidador),
// grouping per-dog rows into time-window blocks positioned on the hour grid.
// Re-reads on every "cal:nav" and on "supa:refresh".
function mount(el, inputs, on) {
  el.style.display = "none";

  var L10N = {
    es: {
      MES: ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"],
      MESC: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
      DIAS: ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"],
      DIASC: ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]
    },
    en: {
      MES: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
      MESC: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
      DIAS: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
      DIASC: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    }
  };
  function LX() { return L10N[globalThis.__lang === "en" ? "en" : "es"]; }
  var MES, MESC, DIAS, DIASC;
  function setL() { var x = LX(); MES = x.MES; MESC = x.MESC; DIAS = x.DIAS; DIASC = x.DIASC; }
  setL();
  var HBASE = 6, HFIN = 20; // the hours drawn: calendario.horas has the same ones
  var RH = 3;               // rem per hour row (styles.css .dd-cal-times)

  // Date/color helpers: single source of truth on globalThis.__ddUtils (authActions.ts).
  var U = globalThis.__ddUtils;
  var pad = U.pad, iso = U.iso, today = U.today, addDays = U.addDays, colorFor = U.colorFor;
  function parse(s) { if (!s) return new Date(); var a = s.split("-"); return new Date(+a[0], +a[1] - 1, +a[2], 12, 0, 0); }
  function wdIdx(d) { return (d.getDay() + 6) % 7; }            // Monday-first 0..6
  function mondayOf(d) { return addDays(d, -wdIdx(d)); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function timeNum(t) { if (!t) return HBASE; var a = String(t).split(":"); return (+a[0]) + (+a[1] || 0) / 60; }

  function dayCol(d, sel, nombres) {
    var di = iso(d);
    return { dia: di, n: String(d.getDate()), wd: nombres[wdIdx(d)], hoy: di === today(), sel: di === sel };
  }

  function diaLabel(fecha) { var d = parse(fecha); return DIASC[wdIdx(d)] + " " + d.getDate() + " " + MESC[d.getMonth()]; }

  function buildMini(A, sel, view) {
    var first = new Date(A.getFullYear(), A.getMonth(), 1, 12);
    var gridStart = mondayOf(first);
    var offset = wdIdx(first);
    var dim = new Date(A.getFullYear(), A.getMonth() + 1, 0).getDate();
    var total = Math.ceil((offset + dim) / 7) * 7;
    var t = today(), wkS = null, wkE = null;
    if (view === "semana") { var m = mondayOf(A); wkS = iso(m); wkE = iso(addDays(m, 6)); }
    var cells = [];
    for (var i = 0; i < total; i++) {
      var d = addDays(gridStart, i), di = iso(d);
      var inWk = wkS && di >= wkS && di <= wkE;
      cells.push({
        n: String(d.getDate()), dia: di,
        mut: d.getMonth() !== A.getMonth(),
        hoy: di === t, sel: di === sel,
        wk: !!inWk, first: !!inWk && di === wkS, last: !!inWk && di === wkE
      });
    }
    return cells;
  }

  function buildMonth(A, sel, counts) {
    var first = new Date(A.getFullYear(), A.getMonth(), 1, 12);
    var gridStart = mondayOf(first);
    var offset = wdIdx(first);
    var dim = new Date(A.getFullYear(), A.getMonth() + 1, 0).getDate();
    var total = Math.ceil((offset + dim) / 7) * 7;
    var t = today(), cells = [];
    for (var i = 0; i < total; i++) {
      var d = addDays(gridStart, i), di = iso(d);
      cells.push({
        n: String(d.getDate()), dia: di,
        mut: d.getMonth() !== A.getMonth(),
        hoy: di === t, sel: di === sel,
        count: (counts && counts[di]) || 0
      });
    }
    return cells;
  }

  // One block per outing: the dogs of the same group, day, time and service.
  function buildGroups(rows) {
    var groups = {}, order = [];
    (rows || []).forEach(function (r) {
      var d = r.detalle || {}, svc = r.servicios || {}, p = r.perros || {};
      var hora = d.hora || "08:00", tipo = r.tipo || "paseo";
      var key = r.fecha + "|" + hora + "|" + tipo + "|" + (svc.nombre || "") + "|" + (r.grupo_id || "");
      if (!groups[key]) { groups[key] = { gid: key, grupoId: r.grupo_id || "", zona: (r.grupos && r.grupos.zona) || "", fecha: r.fecha, hora: hora, tipo: tipo, svc: svc.nombre || cap(tipo), dur: 0, dogs: [] }; order.push(key); }
      var g = groups[key];
      var dur = d.duracion || svc.duracion_min || 60;
      if (dur > g.dur) g.dur = dur;
      g.dogs.push({
        id: r.id, nombre: p.nombre || "Perro", conducta: p.conducta || "", obs: p.tips || "",
        raza: p.raza || "", tamano: p.tamano || "", foto: globalThis.__ddUtils.perroFoto(p.id, p.foto_at),
        estado: r.estado || "programado"
      });
    });
    return order.map(function (k) { return groups[k]; });
  }

  // One positioned block per grupo.
  function eventoOf(g) {
    var start = timeNum(g.hora), durH = Math.max(1, (g.dur || 60) / 60);
    var endN = start + durH, hh = Math.floor(endN), mm = Math.round((endN - hh) * 60);
    var desde = Math.min(Math.max(start, HBASE), HFIN - 1); // what is earlier or later than the grid shows at its edge
    return {
      id: g.gid,
      grupoId: g.grupoId,
      titulo: g.zona || g.svc,
      servicio: g.svc,
      nombres: U.lista(g.dogs.map(function (d) { return d.nombre; })),
      dia: g.fecha,
      diaLabel: diaLabel(g.fecha),
      desde: g.hora,
      hasta: pad(hh) + ":" + pad(mm),
      top: rem(desde - HBASE),
      alto: rem(Math.max(1, Math.min(endN, HFIN) - desde)),
      color: colorFor(g.tipo),
      svcKey: g.tipo,
      estado: U.estadoGrupo(g.dogs.map(function (d) { return d.estado; })),
      past: g.fecha < today()
    };
  }
  function rem(horas) { return Math.round(horas * RH * 100) / 100; }

  // Two at the same hour share the width of the day: neither hides the other.
  function carriles(evs) {
    var juntos = [], fin = 0, dia = "";
    function reparte() { var n = Math.max.apply(null, [0].concat(juntos.map(function (e) { return e.carril; }))) + 1; juntos.forEach(function (e) { e.ancho = Math.floor(100 / n); e.izq = Math.floor(100 / n) * e.carril; }); juntos = []; }
    evs.sort(function (a, b) { return a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : a.top - b.top; }).forEach(function (e) {
      if (e.dia !== dia || e.top >= fin) { reparte(); fin = 0; dia = e.dia; }
      var ocupados = juntos.filter(function (o) { return o.top + o.alto > e.top; }).map(function (o) { return o.carril; });
      e.carril = 0;
      while (ocupados.indexOf(e.carril) >= 0) e.carril++;
      juntos.push(e);
      fin = Math.max(fin, e.top + e.alto);
    });
    reparte();
    return evs;
  }

  // Flat per-dog rows for the ficha, keyed by the group's id (gid).
  function detalleOf(groups) {
    var out = [];
    groups.forEach(function (g) {
      g.dogs.forEach(function (dog) {
        out.push({
          id: dog.id, gid: g.gid, perro: dog.nombre, conducta: dog.conducta, obs: dog.obs,
          raza: dog.raza, tamano: dog.tamano, foto: dog.foto, estado: dog.estado
        });
      });
    });
    return out;
  }

  var nav = globalThis.__calNav || { anchor: today(), view: "semana", sel: today() };

  // Franjas NO disponibles (horario laboral) por columna, posicionadas en la grilla.
  var DKEY = ["lun", "mar", "mie", "jue", "vie", "sab", "dom"];
  function buildNoDisp(cols, horario) {
    var GS = HBASE, GE = HFIN, out = [];
    if (!horario || !Array.isArray(horario.dias)) return out;   // sin horario configurado → no sombrear
    (cols || []).forEach(function (c) {
      var dk = DKEY[wdIdx(parse(c.dia))];
      var ranges;
      if (!horario || !horario.dias || horario.dias.indexOf(dk) < 0) {
        ranges = [[GS, GE]];                      // día no laboral → todo gris
      } else {
        var fr = (horario.franjas || []).map(function (f) {
          return [Math.max(GS, parseInt(f[0], 10) || GS), Math.min(GE, parseInt(f[1], 10) || GE)];
        }).filter(function (f) { return f[1] > f[0]; }).sort(function (a, b) { return a[0] - b[0]; });
        ranges = []; var cur = GS;
        fr.forEach(function (f) { if (f[0] > cur) ranges.push([cur, f[0]]); cur = Math.max(cur, f[1]); });
        if (cur < GE) ranges.push([cur, GE]);      // complemento de las franjas
      }
      ranges.forEach(function (r) {
        out.push({ dia: c.dia, top: rem(r[0] - GS), alto: rem(r[1] - r[0]) });
      });
    });
    return out;
  }

  // Vacaciones / descansos: día dentro de algún rango → bloque de día completo.
  function inVaca(dia, vacas) {
    for (var i = 0; i < (vacas || []).length; i++) { var v = vacas[i]; if (dia >= v.desde && dia <= v.hasta) return v.nota || ""; }
    return null;
  }
  function buildDescansos(cols, vacas) {
    var out = [];
    (cols || []).forEach(function (c) { var n = inVaca(c.dia, vacas); if (n !== null) out.push({ dia: c.dia, nota: n }); });
    return out;
  }
  function buildVacaOff(cols, vacas) {
    var out = [];
    (cols || []).forEach(function (c) { if (inVaca(c.dia, vacas) !== null) out.push({ dia: c.dia, top: 0, alto: rem(HFIN - HBASE) }); });
    return out;
  }

  var visto = "", turno = 0, cuentas = null;   // the range drawn, the last load asked for, the walks per day of the month
  function load() {
    setL();                                   // idioma actual para nombres de mes/día
    var anchor = nav.anchor || today();
    var view = nav.view || "semana";
    var sel = nav.sel || anchor;
    var A = parse(anchor);

    // Structure (no I/O) — push immediately so the grid is responsive to nav.
    var start, end, cols = [];
    if (view === "dia") { start = A; end = A; cols = [dayCol(A, sel, DIAS)]; }
    else if (view === "mes") {
      var f = new Date(A.getFullYear(), A.getMonth(), 1, 12);
      start = mondayOf(f); end = addDays(start, 41);
    } else {
      var m = mondayOf(A); start = m; end = addDays(m, 6);
      for (var i = 0; i < 7; i++) cols.push(dayCol(addDays(m, i), sel, DIASC));
    }

    var label;
    if (view === "dia") label = DIAS[wdIdx(A)] + " " + A.getDate() + " " + MESC[A.getMonth()] + " " + A.getFullYear();
    else if (view === "mes") label = MES[A.getMonth()] + " " + A.getFullYear();
    else { var mm2 = mondayOf(A), ee2 = addDays(mm2, 6); var otroAno = ee2.getFullYear() !== mm2.getFullYear(), otroMes = ee2.getMonth() !== mm2.getMonth(); label = mm2.getDate() + (otroMes ? " " + MESC[mm2.getMonth()] : "") + (otroAno ? " " + mm2.getFullYear() : "") + "–" + ee2.getDate() + " " + MESC[ee2.getMonth()] + " " + ee2.getFullYear(); }

    on.label(label);
    on.mesLabel(MES[A.getMonth()] + " " + A.getFullYear());
    on.cols(cols);
    on.mini(buildMini(A, sel, view));
    // Another range is not known until it answers; the same one (a refresh, another day picked) keeps what is drawn.
    var rango = view + iso(start) + iso(end), t = ++turno;
    if (rango !== visto) {
      visto = rango; cuentas = null;
      on.lectura("calendario", "");
      on.eventos([]); on.detalle([]); on.noDisp([]); if (on.descansos) on.descansos([]);
    }
    on.month(buildMonth(A, sel, cuentas));

    // Data — query the visible range (history included: any past/future date).
    // supa se lee en cada llamada (no se captura en mount): robusto y testeable.
    var supa = globalThis.__supa;
    if (!supa) return;
    globalThis.__ddSesion().then(function (s) {
      var uid = s.uid;
      if (!uid) return;
      // Horario laboral (del paseador) + días sin servicio (del negocio: negocios.cierres) → disponibilidad y descansos.
      Promise.all([
        supa.from("profiles").select("horario").eq("id", uid).single(),
        s.negocioId ? supa.from("negocios").select("cierres").eq("id", s.negocioId).single() : Promise.resolve({ data: null }),
        paseos(supa, uid, start, end)
      ]).then(function (res) {
        if (t !== turno || !globalThis.__ddUtils.leida(on, "calendario", res.filter(function (r) { return !r || r.error; })[0] || res[2])) return;
        var pr = res[0], data = res[2].data || [];
        var horario = (pr.data && pr.data.horario) || {};
        var vacas = (res[1].data && res[1].data.cierres) || [];
        if (on.vacas) on.vacas(vacas);
        if (view !== "mes") {
          if (on.descansos) on.descansos(buildDescansos(cols, vacas));
          on.noDisp(buildNoDisp(cols, horario).concat(buildVacaOff(cols, vacas)));
          var groups = buildGroups(data);
          on.eventos(carriles(groups.map(eventoOf)));
          on.detalle(detalleOf(groups));
          // Dog photos come from the photo Worker: drawn again once they are cached.
          globalThis.__ddUtils.perroFotos(data.map(function (r) { return r.perros; })).then(function (n) { if (n) load(); });
        } else {
          cuentas = {};
          data.forEach(function (r) { cuentas[r.fecha] = (cuentas[r.fecha] || 0) + 1; });
          on.month(buildMonth(A, sel, cuentas));
        }
      });
    });
  }

  // Every row of the range (a month view can pass the 1000-row cap); the order ends in id.
  function paseos(supa, uid, start, end) {
    return globalThis.__ddUtils.pageAll(function () {
      return supa.from("prestaciones")
        .select("id,estado,tipo,fecha,grupo_id,detalle,perros(id,nombre,conducta,tips,raza,tamano,foto_at),servicios(nombre,duracion_min),grupos(zona)")
        .eq("cuidador_id", uid)
        .neq("estado", "cancelado")   // a booking the client cancelled is not on the walker's calendar
        .gte("fecha", iso(start))
        .lte("fecha", iso(end))
        .order("id");
    });
  }

  function onNav(e) { if (e && e.detail) nav = e.detail; load(); }

  load();
  window.addEventListener("cal:nav", onNav);
  window.addEventListener("supa:refresh", load);
  window.addEventListener("lang:changed", load);
}
