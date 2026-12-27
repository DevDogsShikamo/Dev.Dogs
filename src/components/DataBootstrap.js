// Bootstrap de datos CONSOLIDADO — montado UNA sola vez en el root de la app
// (no por sección), así navegar entre secciones NO vuelve a pedir. Hidrata los
// stores una vez y recarga en "supa:refresh" (que dispara cada escritura).
//
// La sesión {uid, negocioId} se resuelve UNA vez y se comparte entre todos los
// loaders: camino rápido desde el auth store persistido en localStorage (0 red),
// fallback a getUser → profiles solo si falta. La memo vive en el closure; al
// hacer logout dd-app se desmonta y la memo se limpia sola.
//
// IMPORTANTE (gotcha Muten): NO retornar función desde mount — Muten la trata
// como "updater" reactivo, no como cleanup, y romper listeners. Los listeners de
// window mueren con la página al hacer logout.
function mount(el, inputs, on) {
  el.style.display = "none";

  // ---------- helpers de fecha/idioma (grupos de hoy) ----------
  var MESC_ES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  var MESC_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var DIAS_ES = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  var DIAS_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  var EMO = ["🐕", "🐩", "🦮", "🐺", "🐶", "🐕‍🦺"];
  function EN() { return globalThis.__lang === "en"; }
  // Date helpers: single source of truth on globalThis.__ddUtils (authActions.ts).
  var U = globalThis.__ddUtils;
  var p = U.pad, today = U.today;
  // Every list below is read whole with U.pageAll (PostgREST caps a select at 1000 rows); each order ends in id.
  function nowNum() { var d = new Date(); return d.getHours() + d.getMinutes() / 60; }
  function timeNum(t) { if (!t) return 8; var a = String(t).split(":"); return (+a[0]) + (+a[1] || 0) / 60; }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  // Estado del grupo derivado de sus perros: finalizado si todos terminaron/no salieron;
  // en_curso si alguno arrancó; si no, programado.
  function grupoEstado(estados) {
    var activos = estados.filter(function (e) { return e !== "no_asistio"; });
    if (activos.length === 0) return "finalizado";
    if (activos.every(function (e) { return e === "finalizado"; })) return "finalizado";
    if (activos.some(function (e) { return e === "en_curso" || e === "recibido"; })) return "en_curso";
    return "programado";
  }
  function fechaLabel() {
    var d = new Date(), dias = EN() ? DIAS_EN : DIAS_ES, mesc = EN() ? MESC_EN : MESC_ES;
    return EN() ? (dias[(d.getDay() + 6) % 7] + ", " + mesc[d.getMonth()] + " " + d.getDate())
                : (dias[(d.getDay() + 6) % 7] + " " + d.getDate() + " " + mesc[d.getMonth()]);
  }

  // ---------- PERROS (catálogo + relaciones simétricas) ----------
  function loadPerros() {
    var supa = globalThis.__supa;
    if (!supa) return;
    globalThis.__ddSesion().then(function (s) {
      if (!s.negocioId) return;
      U.pageAll(function () {
        return supa.from("perros")
          .select("id,nombre,raza,tamano,conducta,tips,foto_at,sociabilidad,en_celo,enfermedad_contagiosa,certificado_salud,incompatibles")
          .eq("negocio_id", s.negocioId).eq("activo", true).order("nombre").order("id");
      }).then(function (res) {
          if (res && res.error) return;   // SWR: no pisar el cache si la red falló
          var raw = res.data || [];
          var RANK = { cuidado: 1, tolera: 2, no_tolera: 3 };
          var byId = {};
          raw.forEach(function (r) { byId[r.id] = r; });
          var union = {};
          raw.forEach(function (r) { union[r.id] = {}; });
          function put(a, b, nivel, nota, motivo) {
            if (a === b || !union[a] || !byId[b]) return;
            if (!union[a][b]) union[a][b] = { nivel: nivel || "no_tolera", nota: nota || "", motivo: motivo || "" };
          }
          raw.forEach(function (r) {
            (r.incompatibles || []).forEach(function (e) {
              var other = (e && e.id) ? e.id : e;
              put(r.id, other, (e && e.nivel) ? e.nivel : "no_tolera", (e && e.nota) ? e.nota : "", (e && e.motivo) ? e.motivo : "");
              put(other, r.id, (e && e.nivel) ? e.nivel : "no_tolera", (e && e.nota) ? e.nota : "", (e && e.motivo) ? e.motivo : "");
            });
          });
          var perros = raw.map(function (r) {
            var rel = union[r.id], ids = Object.keys(rel), worst = "";
            ids.forEach(function (x) { if ((RANK[rel[x].nivel] || 0) > (RANK[worst] || 0)) worst = rel[x].nivel; });
            return {
              id: r.id, nombre: r.nombre || "", raza: r.raza || "", tamano: r.tamano || "",
              conducta: r.conducta || "", tips: r.tips || "", foto: U.perroFoto(r.id, r.foto_at),
              sociabilidad: r.sociabilidad || "", celo: !!r.en_celo, contagio: !!r.enfermedad_contagiosa, certificado: r.certificado_salud || "",
              relN: ids.length, relWorst: worst
            };
          });
          on.perros(perros);
          if (on.loaded) on.loaded(true);
          if (on.relaciones) {
            var flat = [];
            raw.forEach(function (r) {
              var rel = union[r.id];
              Object.keys(rel).forEach(function (otherId) {
                var o = byId[otherId];
                if (!o) return;
                flat.push({
                  id: r.id + "|" + otherId, deId: r.id, aId: otherId,
                  aNombre: o.nombre || "", aFoto: U.perroFoto(o.id, o.foto_at), aRaza: o.raza || "",
                  nivel: rel[otherId].nivel, nota: rel[otherId].nota, motivo: rel[otherId].motivo || ""
                });
              });
            });
            on.relaciones(flat);
          }
          // Profile photos arrive from the photo Worker after the list: re-read once they are cached.
          U.perroFotos(raw).then(function (n) { if (n) loadPerros(); });
        });
    });
  }

  // ---------- SERVICIOS + ZONAS ----------
  function loadServicios() {
    var supa = globalThis.__supa;
    if (!supa) return;
    globalThis.__ddSesion().then(function (s) {
      if (!s.negocioId) return;
      if (on.zonas) {
        supa.from("negocios").select("zonas").eq("id", s.negocioId).single().then(function (nr) {
          if (nr && nr.error) return;   // SWR: no pisar el cache si falló
          on.zonas((nr.data && nr.data.zonas) || []);
        });
      }
      if (on.servicios) {
        U.pageAll(function () {
          return supa.from("servicios")
            .select("id,nombre,tipo,duracion_min,modelo_cobro,tarifas(precio,precio_mensual)")
            .eq("negocio_id", s.negocioId).eq("activo", true).order("tipo").order("id");
        }).then(function (res) {
            if (res && res.error) return;   // SWR: no pisar el cache si falló
            var rows = (res.data || []).map(function (r) {
              var mensual = r.modelo_cobro === "mensual", t = r.tarifas || {};   // tarifas: null si el rol no ve precios
              return {
                id: r.id, nombre: r.nombre || "", tipo: r.tipo || "paseo", duracion: r.duracion_min || 0,
                precio: mensual ? (t.precio_mensual || 0) : (t.precio || 0), modelo: mensual ? "mensual" : "por_uso"
              };
            });
            on.servicios(rows);
          });
      }
    });
  }

  // ---------- GRUPOS (ABM: todas las salidas) ----------
  function loadGruposAdmin() {
    var supa = globalThis.__supa;
    if (!supa || !on.todos) return;
    globalThis.__ddSesion().then(function (s) {
      if (!s.negocioId) return;
      U.pageAll(function () {
        return supa.from("grupos")
          .select("id,nombre,zona,hora,duracion_min,color,servicio_id,servicios(nombre),grupo_membresias(perro_id,activo,recurrencia,perros(nombre))")
          .eq("negocio_id", s.negocioId).eq("activo", true).order("hora").order("id");
      }).then(function (res) {
          if (res && res.error) return;   // SWR: no pisar el cache si falló
          var miembros = [];
          var rows = (res.data || []).map(function (r) {
            miembros = miembros.concat(globalThis.__ddUtils.miembros(r.id, r.grupo_membresias));
            return {
              id: r.id, nombre: r.nombre || "", zona: r.zona || "", hora: r.hora || "08:00",
              horaNum: parseInt(String(r.hora || "8"), 10) || 8, minNum: parseInt(String(r.hora || "").slice(3, 5), 10) || 0, duracion: r.duracion_min || 60,
              servicio: r.servicio_id || "", color: r.color || "purple"
            };
          });
          on.todos(rows);
          if (on.miembros) on.miembros(miembros);
        });
    });
  }

  // ---------- GRUPOS DE HOY (timeline + perros del día + conflictos) ----------
  function loadGruposHoy() {
    var supa = globalThis.__supa;
    if (!supa || !on.groups) return;
    globalThis.__ddSesion().then(function (s) {
      if (!s.uid) return;
      U.pageAll(function () {
        return supa.from("prestaciones")
          .select("id,fecha,estado,tipo,detalle,perros(id,nombre,foto_at,incompatibles,en_celo,enfermedad_contagiosa,certificado_salud),servicios(nombre,duracion_min)")
          // A booking the client cancelled is not walked: it stays out of today's groups.
          .eq("cuidador_id", s.uid).eq("fecha", today()).neq("estado", "cancelado").order("id");
      }).then(function (res) {
          if (res && res.error) return;   // no pisar con vacío si la red falló
          var rows = res.data || [], groups = {}, order = [], perrosSeen = {}, perrosHoy = [], perrosPaseo = [];
          rows.forEach(function (r) {
            var d = r.detalle || {}, svc = r.servicios || {}, pobj = r.perros || {};
            var hora = d.hora || "08:00", tipo = r.tipo || "paseo", estado = r.estado || "programado";
            var key = hora + "|" + tipo + "|" + (svc.nombre || "");
            if (!groups[key]) { groups[key] = { gid: r.id, hora: hora, tipo: tipo, svc: svc.nombre || "", dur: 0, dogs: [], presIds: [], estados: [], recibido: "", entrega: "" }; order.push(key); }
            var g = groups[key], dur = d.duracion || svc.duracion_min || 60;
            if (dur > g.dur) g.dur = dur;
            // Ley 2480 arts. 7 and 9.7: a dog in heat or with a contagious disease does not start a walk, daycare
            // or training (the server leaves its row as it was), so it stays out of the ids the group starts and
            // finishes and out of the group state.
            var retenido = (tipo === "paseo" || tipo === "guarderia" || tipo === "adiestramiento") && estado === "programado";
            var celo = retenido && !!pobj.en_celo;
            var contagio = retenido && !!pobj.enfermedad_contagiosa;
            if (!celo && !contagio) { g.presIds.push(r.id); g.estados.push(estado); }
            if (d.hora_recibido && !g.recibido) g.recibido = d.hora_recibido;
            if (d.hora_entrega && !g.entrega) g.entrega = d.hora_entrega;
            var nombre = pobj.nombre || "Perro";
            g.dogs.push({ id: pobj.id || "", presId: r.id, nombre: nombre, foto: U.perroFoto(pobj.id, pobj.foto_at), estado: estado, inc: pobj.incompatibles || [] });
            perrosPaseo.push({ id: r.id, perroId: pobj.id || "", gkey: key, fecha: r.fecha, hora: d.hora || "", tipo: tipo, nombre: nombre, estado: estado, motivo: d.motivo_no_salio || "", celo: celo, contagio: contagio, cert: pobj.certificado_salud || "" });
            if (!perrosSeen[nombre]) { perrosSeen[nombre] = true; perrosHoy.push({ nombre: nombre }); }
          });
          // A group whose dogs are all held back (in heat or contagious) never starts: it stays programado and each dog is marked "No salió".
          var cards = order.map(function (k) {
            var g = groups[k], start = timeNum(g.hora), durH = Math.max(1, (g.dur || 60) / 60);
            var endN = start + durH, hh = Math.floor(endN), mm = Math.round((endN - hh) * 60), count = g.dogs.length;
            return {
              id: g.gid, titulo: g.svc || cap(g.tipo), desde: g.hora, hasta: p(hh) + ":" + p(mm), endNum: endN,
              mins: Math.round(durH * 60), count: count,
              c1: count > 0 ? EMO[0] : "", c2: count > 1 ? EMO[1] : "", c3: count > 2 ? EMO[2] : "",
              extra: count > 3 ? count - 3 : 0, estado: g.estados.length ? grupoEstado(g.estados) : "programado", gkey: k,
              presIds: g.presIds.join(","), recibido: g.recibido, entrega: g.entrega, prox: false
            };
          }).sort(function (a, b) { return a.desde < b.desde ? -1 : 1; });
          if (cards.length) {
            var now = nowNum(), pick = -1;
            for (var i = 0; i < cards.length; i++) { if (cards[i].endNum >= now) { pick = i; break; } }
            if (pick < 0) pick = cards.length - 1;
            cards[pick].prox = true;
          }
          on.groups(cards);
          if (on.fecha) on.fecha(fechaLabel());
          if (on.perrosHoy) on.perrosHoy(perrosHoy);
          if (on.perrosPaseo) on.perrosPaseo(perrosPaseo);
          if (on.paradas) loadParadas(rows);

          // Conflictos: pares incompatibles en la MISMA salida (tolera NO cuenta).
          if (on.conflictos) {
            var RANK = { cuidado: 1, no_tolera: 2 };
            function relBetween(a, b) {
              var e = (a.inc || []).filter(function (x) { return x && x.id === b.id; })[0];
              if (!e) e = (b.inc || []).filter(function (x) { return x && x.id === a.id; })[0];
              return e || null;
            }
            var conflictos = [];
            order.forEach(function (k) {
              var g = groups[k], ds = g.dogs, label = (g.svc || cap(g.tipo)) + " · " + g.hora;
              for (var i = 0; i < ds.length; i++) {
                for (var j = i + 1; j < ds.length; j++) {
                  if (!ds[i].id || !ds[j].id || ds[i].id === ds[j].id) continue;
                  var e = relBetween(ds[i], ds[j]);
                  if (!e || e.nivel === "tolera") continue;
                  conflictos.push({
                    id: ds[i].id + "|" + ds[j].id + "|" + k, salida: label,
                    aId: ds[i].id, aNombre: ds[i].nombre, aFoto: ds[i].foto,
                    bId: ds[j].id, bNombre: ds[j].nombre, bFoto: ds[j].foto,
                    nivel: e.nivel || "no_tolera", motivo: e.motivo || "", nota: e.nota || ""
                  });
                }
              }
            });
            conflictos.sort(function (a, b) { return (RANK[b.nivel] || 0) - (RANK[a.nivel] || 0); });
            on.conflictos(conflictos);
          }
          U.perroFotos(rows.map(function (r) { return r.perros; })).then(function (n) { if (n) loadGruposHoy(); });
        });
    });
  }

  // ---------- STOPS OF TODAY'S MAP (M2) ----------
  // One stop per dog walked today (rows: today's prestaciones of the walker), with its pickup point when the dog has
  // one (recogida_mis_paseos, today only: the store persists it for the offline map). A failed read keeps the stored
  // stops instead of turning every dog into "Sin punto de recogida".
  function loadParadas(rows) {
    var supa = globalThis.__supa, hoy = today(), seen = {}, paradas = [];
    rows.forEach(function (r) {
      var pobj = r.perros || {}, hora = (r.detalle && r.detalle.hora) || "";
      if (!pobj.id) return;
      if (seen[pobj.id]) { if (hora && hora < seen[pobj.id].hora) seen[pobj.id].hora = hora; return; }
      seen[pobj.id] = { id: pobj.id, nombre: pobj.nombre || "Perro", hora: hora, lat: 0, lng: 0, nota: "", tiene: false };
      paradas.push(seen[pobj.id]);
    });
    supa.rpc("recogida_mis_paseos", { p_desde: hoy, p_hasta: hoy }).then(function (res) {
      if (!res || res.error) return;
      (res.data || []).forEach(function (p) {
        var s = seen[p.perro_id];
        if (s) { s.lat = Number(p.lat); s.lng = Number(p.lng); s.nota = p.nota || ""; s.tiene = true; }
      });
      paradas.sort(function (a, b) { return a.hora < b.hora ? -1 : a.hora > b.hora ? 1 : (a.nombre < b.nombre ? -1 : 1); });
      on.paradas(paradas);
    });
  }

  // ---------- INVITACIONES (panel "invitar cliente" del paseador independiente) ----------
  // Solo correo y vencimiento; el código existe una única vez, al crearla. RLS: solo el dueño las lee.
  function loadInvitaciones() {
    var supa = globalThis.__supa;
    if (!supa || !on.invitaciones) return;
    globalThis.__ddSesion().then(function (s) {
      if (!s.negocioId) return;
      U.pageAll(function () {
        return supa.from("invitaciones").select("id,rol,email,estado,expires_at").eq("negocio_id", s.negocioId)
          .eq("estado", "pendiente").gt("expires_at", new Date().toISOString()).order("created_at").order("id");
      }).then(function (res) {
          if (res && res.error) return;   // SWR: no pisar el cache si falló
          on.invitaciones((res.data || []).map(function (i) {
            return { id: i.id, rol: i.rol || "", email: i.email || "", estado: i.estado || "", vence: new Date(i.expires_at).toLocaleDateString("es") };
          }));
        });
    });
  }

  // ---------- PEOPLE (the independent walker owns his business): his clients and the owners of each dog ----------
  // For the principal-owner picker and "Dar de baja". RLS: only the owner reads them; a company walker gets empty lists.
  function loadPersonas() {
    var supa = globalThis.__supa;
    if (!supa || !on.clientes) return;
    globalThis.__ddSesion().then(function (s) {
      if (!s.negocioId) return;
      U.pageAll(function () { return supa.from("profiles").select("id,nombre").eq("negocio_id", s.negocioId).eq("rol", "cliente").order("nombre").order("id"); }).then(function (cr) {
        if (cr && cr.error) return;   // SWR: keep what is shown if the network failed
        on.clientes((cr.data || []).map(function (c) { return { id: c.id, nombre: c.nombre || "", telefono: "" }; }));
      });
      if (!on.duenos) return;
      U.pageAll(function () { return supa.from("perro_duenos").select("perro_id,dueno_id,rol,profiles!dueno_id(nombre)").eq("estado", "activo").order("id"); }).then(function (dr) {
        if (dr && dr.error) return;
        on.duenos((dr.data || []).map(function (d) {
          return { id: d.dueno_id, perroId: d.perro_id, nombre: (d.profiles && d.profiles.nombre) || "", rol: d.rol || "" };
        }));
      });
    });
  }

  // ---------- LEGAL IDENTITY (Ley 1480 art. 50 and 53; the independent walker owns his business) ----------
  function loadIdentidad() {
    var supa = globalThis.__supa;
    if (!supa || !on.identidad) return;
    globalThis.__ddSesion().then(function (s) {
      if (!s.negocioId) return;
      // Perfil > Ayuda: the contact of the business, which every member reads (a CC/CE/PAS shows its last 4 digits).
      if (on.contacto) supa.rpc("negocio_identidad_publica").then(function (cr) { if (!(cr && cr.error)) on.contacto(cr.data || []); });
      supa.from("negocio_identidad").select("razon_social,doc_tipo,doc_numero,direccion,telefono,correo").eq("negocio_id", s.negocioId).maybeSingle().then(function (ir) {
        if (ir && ir.error) return;   // SWR: keep what is shown if the network failed
        on.identidad(ir.data ? [ir.data] : []);
      });
    });
  }

  // ---------- BOOKINGS WITHOUT AN ASSIGNEE (the independent walker takes them: "Tomar") ----------
  // RLS: only the owner and office read them, so a company walker gets an empty list.
  function loadSinAsignar() {
    var supa = globalThis.__supa;
    if (!supa || !on.sinAsignar) return;
    globalThis.__ddSesion().then(function (s) {
      if (!s.negocioId) return;
      U.pageAll(function () {
        return supa.from("prestaciones").select("id,fecha,detalle,tipo,perros(nombre),servicios(nombre)")
          .eq("negocio_id", s.negocioId).is("cuidador_id", null).eq("estado", "programado")
          .gte("fecha", today()).not("tipo", "in", "(comida,accesorio)").order("fecha").order("id");
      }).then(function (res) {
          if (res && res.error) return;   // SWR: keep what is shown if the network failed
          on.sinAsignar((res.data || []).map(function (r) {
            return { id: r.id, fecha: r.fecha || "", hora: (r.detalle && r.detalle.hora) || "", servicio: (r.servicios && r.servicios.nombre) || cap(r.tipo || ""), perro: (r.perros && r.perros.nombre) || "Perro" };
          }));
        });
    });
  }

  function loadAll() {
    loadSinAsignar();
    loadPersonas();
    loadIdentidad();
    loadInvitaciones();
    loadPerros();
    loadServicios();
    loadGruposAdmin();
    loadGruposHoy();
  }

  loadAll();
  window.addEventListener("supa:refresh", loadAll);
  // Código recién creado (data.ts invitarCrear): se entrega una vez a la página.
  window.addEventListener("invite:code", function (e) { if (on.codigoNuevo) on.codigoNuevo(e.detail); });
  // Solo grupos-hoy depende del idioma (etiqueta de fecha + emojis).
  window.addEventListener("lang:changed", loadGruposHoy);
  window.addEventListener("isla:refresh", loadGruposHoy); // Byte's island, before a notice (lib/isla.js)

  // ---- Fase 2: Realtime (push). Suscribe a los cambios de las tablas del usuario;
  // cada cambio recarga SOLO el dominio afectado (granular), sin polling. Requiere
  // Realtime habilitado (supabase/migration_realtime.sql). Si no lo está, subscribe()
  // no recibe eventos y la app sigue andando por supa:refresh — es aditivo, no rompe.
  function reCal() {
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("cal:nav", { detail: globalThis.__calNav || {} }));
  }
  function subscribeRealtime() {
    var supa = globalThis.__supa;
    if (!supa || !supa.channel) return;
    globalThis.__ddSesion().then(function (s) {
      if (!s.negocioId) return;
      // Limpia una suscripción previa (p.ej. tras re-login) para no mezclar usuarios.
      if (globalThis.__ddChannel && supa.removeChannel) { try { supa.removeChannel(globalThis.__ddChannel); } catch (e) {} }
      var PG = "postgres_changes";
      var neg = "negocio_id=eq." + s.negocioId;
      var ch = supa.channel("dd-" + s.negocioId);
      ch.on(PG, { event: "*", schema: "public", table: "perros", filter: neg }, function () { loadPerros(); loadGruposHoy(); reCal(); });
      ch.on(PG, { event: "*", schema: "public", table: "servicios", filter: neg }, function () { loadServicios(); });
      ch.on(PG, { event: "*", schema: "public", table: "grupos", filter: neg }, function () { loadGruposAdmin(); });
      ch.on(PG, { event: "*", schema: "public", table: "negocios", filter: "id=eq." + s.negocioId }, function () { loadServicios(); });
      if (s.uid) {
        ch.on(PG, { event: "*", schema: "public", table: "prestaciones", filter: "cuidador_id=eq." + s.uid }, function () { loadGruposHoy(); reCal(); });
        ch.on(PG, { event: "*", schema: "public", table: "profiles", filter: "id=eq." + s.uid }, function () { reCal(); });
      }
      ch.subscribe();
      globalThis.__ddChannel = ch;
    });
  }
  subscribeRealtime();
  // Re-intenta suscribir si al montar no había canal (sesión/__supa no listos aún,
  // o la conexión se cayó y se limpió). No re-suscribe si ya hay canal activo.
  window.addEventListener("supa:refresh", function () { if (!globalThis.__ddChannel) subscribeRealtime(); });
}
