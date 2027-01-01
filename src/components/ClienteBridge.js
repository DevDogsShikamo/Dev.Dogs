// Bridge de datos del portal CLIENTE (dueño del perro). Monta 1 vez en el root del
// panel cliente; recarga en "supa:refresh". Lee __supa en cada llamada. Sesión (uid +
// negocioId) del auth store persistido.
function mount(el, inputs, on) {
  var tx = globalThis.__ddUtils.tx;
  el.style.display = "none";
  // Date/session helpers: single source of truth on globalThis.__ddUtils / __ddSesion.
  var U = globalThis.__ddUtils;
  var iso = U.iso, addDaysD = U.addDays, today = U.today;
  // Whole lists past the 1000-row cap (the balance and the statement need every row); orders end in a unique key.
  var todas = U.pageAll;
  // The four causes a business may reject a review for (resenas.motivo_rechazo), as the author reads them.
  var MOTIVOS = { ofensiva: tx("Ofensiva o discriminatoria"), datos_personales: tx("Contiene datos personales"), no_relacionada: tx("No es sobre el servicio"), falsa_o_spam: tx("Falsa o spam") };

  // ---- Fotos del paseo (Worker de fotos, S5b) ---------------------------------------------------
  // Cada foto se pide con mi token y se muestra como blob: (solo en memoria; no se guarda ni hay
  // en la pagina una URL con permiso). Una foto vencida, perdida o sin acceso responde 404: no se
  // muestra nada y no se avisa (WP-7a).
  // Only the ones on screen are downloaded: the last six (home) and those of the walk open in the Agenda (inputs.paseo).
  // A walk has up to ten and they last 30 days.
  var blobs = {}, pedidas = {}; // foto_id -> blob: URL, and its download on the way
  var fotos = [], paseo = inputs.paseo || ""; // one row per photo and walk, the newest first
  // By dog, not by walk id: a long history of walk ids would not fit in the URL. null = could not be read.
  function fotosDe(perroIds) {
    var supa = globalThis.__supa;
    return todas(function () { return supa.from("paseo_foto_perros").select("foto_id,prestacion_id").in("perro_id", perroIds).order("foto_id").order("prestacion_id"); })
      .then(function (r) { return (r && !r.error && r.data) || null; });
  }
  function traer(id, tok) {
    if (blobs[id]) return null;
    return pedidas[id] = pedidas[id] || fetch(globalThis.__ddFotos + "/f/" + id, { headers: { authorization: "Bearer " + tok } })
      .then(function (res) { return res.ok ? res.blob() : null; })
      .then(function (b) { if (b) blobs[id] = URL.createObjectURL(b); })
      .catch(function () { /* sin red: se reintenta en el proximo refresco */ })
      .then(function () { delete pedidas[id]; });
  }
  function mostrar() {
    var primeras = fotos.filter(function (f) { return f.primera; }).slice(0, 6);
    var piden = primeras.concat(fotos.filter(function (f) { return f.paseoId === paseo; }));
    return globalThis.__supa.auth.getSession().then(function (r) {
      var tok = r && r.data && r.data.session && r.data.session.access_token;
      return tok ? Promise.all(piden.map(function (f) { return traer(f.id, tok); })) : null;
    }).then(function () {
      var vigentes = {};
      on.misFotos(fotos.filter(function (f) { vigentes[f.id] = true; return blobs[f.id]; }).map(function (f) { return Object.assign({ url: blobs[f.id] }, f); }));
      Object.keys(blobs).forEach(function (id) { if (!vigentes[id]) { URL.revokeObjectURL(blobs[id]); delete blobs[id]; } });
    });
  }
  function fotosDePaseos(tags, paseos) {
    var de = {}, vistas = {};
    paseos.forEach(function (p) { de[p.id] = p; });
    fotos = tags.filter(function (t) { return de[t.prestacion_id]; })
      .map(function (t) { var p = de[t.prestacion_id]; return { id: t.foto_id, paseoId: p.id, perro: p.perro, fecha: p.fecha }; })
      .sort(function (a, b) { return b.fecha.localeCompare(a.fecha); });
    // A photo of two of my dogs has a row for each one: the home shows it once.
    fotos.forEach(function (f) { f.primera = !vistas[f.id]; vistas[f.id] = true; });
  }
  // What it costs each time; a service with a monthly plan has no price of its own.
  function precioDe(s) { return s.modelo_cobro === "mensual" ? 0 : ((s.tarifas && s.tarifas.precio) || 0); }
  // Novedades (notificaciones in-app): paseos de HOY + paseos finalizados recientes (<=3 dias) que
  // ya tienen fotos para ver. Sin estado "leido": es un panel de lo relevante ahora.
  function novedades(paseos, tags) {
    var conFotos = {};
    tags.forEach(function (t) { conFotos[t.prestacion_id] = true; });
    var cut = iso(addDaysD(new Date(), -3));
    var nov = [];
    paseos.forEach(function (p) {
      if (p.fecha === today() && p.estado !== "finalizado" && p.estado !== "no_asistio" && p.estado !== "cancelado") {
        nov.push({ id: p.id, kind: "hoy", perro: p.perro, servicio: p.servicio, hora: p.hora, fecha: p.fecha, fotos: false });
      }
    });
    paseos.forEach(function (p) {
      if (p.estado === "finalizado" && conFotos[p.id] && p.fecha >= cut) {
        nov.push({ id: p.id, kind: "foto", perro: p.perro, servicio: p.servicio, hora: p.hora, fecha: p.fecha, fotos: true });
      }
    });
    nov.sort(function (a, b) { return (b.fecha + b.hora).localeCompare(a.fecha + a.hora); });
    on.novedades(nov);
  }

  // The home. `sigue` = in its card: who is out now or, if nobody is, who goes next (the one with an hour before the one
  // without it that day), with the other dogs that go at that same time. `primero` = the first of its day, for its
  // title. `proximo` = the next one of its dog.
  function inicio(paseos) {
    var vienen = paseos.filter(function (p) { return p.viene; }), previo = "", vistos = {};
    var uno = vienen.find(fuera) || vienen.find(function (p) { return p.hora && p.fecha === vienen[0].fecha; }) || vienen[0];
    paseos.forEach(function (p) {
      p.sigue = p.viene && fuera(p) === fuera(uno) && p.fecha === uno.fecha && p.hora === uno.hora && p.servicio === uno.servicio;
      p.proximo = p.viene && !vistos[p.perroId];
      if (p.viene) vistos[p.perroId] = true;
      if (p.mensual) return;
      p.primero = p.futuro + p.fecha !== previo;
      previo = p.futuro + p.fecha;
    });
    on.semana([0, 1, 2, 3, 4, 5, 6].map(function (n) {
      var d = addDaysD(new Date(), n), f = iso(d);
      return { id: f, sem: U.DIASC[(d.getDay() + 6) % 7].toLowerCase(), num: String(d.getDate()), hoy: n === 0,
        n: paseos.filter(function (p) { return p.fecha === f && !p.producto && !p.mensual && p.estado !== "cancelado"; }).length };
    }));
  }
  function fuera(p) { return p.estado === "en_curso" || p.estado === "recibido"; }

  function load() {
    var supa = globalThis.__supa;
    if (!supa) return;
    globalThis.__ddSesion().then(function (s) {
      if (!s.uid) return;

      // Mis perros (perro_duenos activos → perros).
      supa.from("perro_duenos").select("perro_id,rol,perros(id,nombre,raza,tamano,conducta,tips,sociabilidad,foto_at,activo,en_celo,enfermedad_contagiosa,certificado_salud)").eq("dueno_id", s.uid).eq("estado", "activo").then(function (res) {
        if (!U.leida(on, "perros", res)) { U.leida(on, "paseos", res); return; }   // the walks are asked for by dog
        var rows = res.data || [];
        var perros = [], ids = [], vivos = [], planes = {};
        rows.forEach(function (r) {
          var d = r.perros || {};
          if (!d.id || d.activo === false) return;   // un perro dado de baja por el negocio ya no se lista
          ids.push(d.id);
          vivos.push(d);
          perros.push({ id: d.id, nombre: d.nombre || "", raza: d.raza || "", tamano: d.tamano || "", conducta: d.conducta || "", tips: d.tips || "", sociabilidad: d.sociabilidad || "", foto: "", celo: !!d.en_celo, contagio: !!d.enfermedad_contagiosa, certificado: d.certificado_salud || "", plan: "", principal: r.rol === "principal" });
        });
        // The profile photo (cached blob: URL, "" = the fallback) and the monthly plan are filled in on each emit.
        function emitPerros() {
          if (on.misPerros) on.misPerros(perros.map(function (d, i) { return Object.assign({}, d, { plan: planes[d.id] || "", foto: U.perroFoto(d.id, vivos[i].foto_at) }); }));
        }
        emitPerros();
        U.perroFotos(vivos).then(function (n) { if (n) emitPerros(); });

        // Monthly plans of my dogs (RLS: the dog's owners read them): the service, plus its end once cancelled.
        if (on.misPerros && ids.length) {
          supa.from("suscripciones").select("perro_id,estado,fin,servicios(nombre)").in("perro_id", ids).in("estado", ["activa", "cancelada"])
            .or("fin.is.null,fin.gte." + today()).then(function (sr) {
              if (sr && sr.error) return;
              planes = {};
              (sr.data || []).forEach(function (p) {
                var plan = (p.servicios && p.servicios.nombre) || "", t = p.estado === "cancelada" ? tx("%1 · termina el %2", plan, U.fechaDe(p.fin + "T12:00:00-05:00")) : plan;
                planes[p.perro_id] = planes[p.perro_id] ? planes[p.perro_id] + " · " + t : t;
              });
              emitPerros();
            });
        }

        // Mis paseos (prestaciones de esos perros).
        if (on.misPaseos && ids.length) {
          todas(function () { return supa.from("prestaciones").select("id,fecha,estado,tipo,detalle,perro_id,cobros(precio_aplicado,cobrable,cobrado),perros(nombre),servicios(nombre)").in("perro_id", ids).order("fecha").order("id"); }).then(function (pr) {
            if (!U.leida(on, "paseos", pr)) return;
            var t = today();
            // Device clock, like today(): the server re-checks with the Bogotá clock.
            var nd = new Date(), ahora = String(nd.getHours()).padStart(2, "0") + ":" + String(nd.getMinutes()).padStart(2, "0");
            var paseos = (pr.data || []).map(function (r) {
              var det = r.detalle || {}, svc = r.servicios || {};
              // A monthly charge of a plan (mensualidades_generar): in the balance and the statement, not in the agenda.
              var mensual = !!det.mensualidad;
              var cb = r.cobros || {};
              var cobrable = cb.cobrable !== false;
              var estado = r.estado || "programado";
              var precio = cobrable ? (cb.precio_aplicado || 0) : 0;
              var producto = r.tipo === "comida" || r.tipo === "accesorio";
              // A cancelled booking is no longer upcoming; only a scheduled service from today on can be cancelled,
              // and a same-day one only before its hour (the rule of reserva_cancelar).
              var futuro = !mensual && (r.fecha || "") >= t && estado !== "cancelado" && estado !== "finalizado" && estado !== "no_asistio";
              var hora = /^\d\d:\d\d$/.test(det.hora || "") ? det.hora : "";
              var aTiempo = r.fecha !== t || !hora || hora > ahora;
              return {
                id: r.id, fecha: r.fecha || "", hora: det.hora || "",
                tipo: r.tipo || "",
                servicio: mensual ? tx("Mensualidad %1 · %2", svc.nombre || r.tipo || "", U.mesLabel(det.mensualidad)) : (svc.nombre || r.tipo || ""),
                estado: estado, perro: (r.perros && r.perros.nombre) || "", perroId: r.perro_id || "",
                precio: precio, facturable: (estado === "finalizado") ? precio : 0,
                cobrable: cobrable, cobrado: !!cb.cobrado, cuidador: "", futuro: futuro,
                producto: producto, mensual: mensual, hoy: r.fecha === t, viene: futuro && !producto && (aTiempo || fuera(r)),
                cancelable: futuro && aTiempo && estado === "programado" && !producto,
                // Pickup and drop-off times the walker marked (paseo_marcar).
                recibido: det.hora_recibido || "", entrega: det.hora_entrega || ""
              };
            });
            // The next walk first; then the past ones, the latest first (a long history no longer hides what is coming).
            paseos.sort(function (a, b) {
              if (a.futuro !== b.futuro) return a.futuro ? -1 : 1;
              return (a.fecha + a.hora).localeCompare(b.fecha + b.hora) * (a.futuro ? 1 : -1);
            });
            inicio(paseos);
            on.misPaseos(paseos);
            // Fotos del paseo: las etiquetas que el RLS me deja ver (solo perros mios, foto subida y vigente).
            // Las novedades usan las etiquetas; las imagenes se piden despues al Worker con mi token.
            fotosDe(ids).then(function (tags) {
              if (on.novedades) novedades(paseos, tags || []);
              if (tags && on.misFotos) { fotosDePaseos(tags, paseos); mostrar(); }
            });
          });
        } else if (on.misPaseos) { on.lectura("paseos", "listo"); inicio([]); on.misPaseos([]); fotos = []; if (on.misFotos) on.misFotos([]); if (on.novedades) on.novedades([]); }
      });

      // Salidas disponibles del negocio (para reservar).
      if (on.salidas && s.negocioId) {
        todas(function () { return supa.from("grupos").select("id,zona,hora,duracion_min,servicio_id,servicios(nombre,tipo,modelo_cobro,tarifas(precio))").eq("negocio_id", s.negocioId).eq("activo", true).order("hora").order("id"); }).then(function (gr) {
          if (!U.leida(on, "salidas", gr)) return;
          var sal = (gr.data || []).map(function (g) {
            var svc = g.servicios || {};
            return { id: g.id, zona: g.zona || "", hora: g.hora || "08:00", servicio: svc.nombre || "", servicioId: g.servicio_id || "", tipo: svc.tipo || "paseo", minutos: g.duracion_min || 0, precio: precioDe(svc), modelo: svc.modelo_cobro || "" };
          });
          on.salidas(sal);
        });
      }

      // The name of my business as stored now (a rename by its owner shows without a new login).
      if (on.negocio && s.negocioId) {
        supa.from("negocios").select("nombre").eq("id", s.negocioId).maybeSingle().then(function (nr) {
          if (nr && !nr.error && nr.data && nr.data.nombre) on.negocio(nr.data.nombre);
        });
      }

      // Mi reseña del negocio (RLS: solo la mía). A rejection carries one of the four fixed causes, shown to me.
      if (on.miResena && s.negocioId) {
        supa.from("resenas").select("rating,texto,publicar_nombre,estado,motivo_rechazo").eq("autor_id", s.uid).eq("negocio_id", s.negocioId).then(function (rr) {
          if (!U.leida(on, "resena", rr)) return;
          on.miResena((rr.data || []).map(function (r) { return { rating: r.rating, texto: r.texto || "", publicar: !!r.publicar_nombre, estado: r.estado || "", motivo: MOTIVOS[r.motivo_rechazo] ? tx("No publicada: %1", MOTIVOS[r.motivo_rechazo]) : tx("No publicada") }; }));
        });
      }

      // Legal identity of the business (Ley 1480 art. 50 and 53): 0 or 1 row, read-only for the client. The RPC
      // masks a personal ID (CC/CE/PAS) to its last 4 digits; the table itself is for the owner and the office.
      if (on.identidad && s.negocioId) {
        supa.rpc("negocio_identidad_publica").then(function (ir) {
          if (!U.leida(on, "identidad", ir)) return;
          on.identidad(ir.data || []);
        });
      }


      // Changes the business proposes (TASK-030 D3): pending, from today on. The text says what changes, in plain words.
      if (on.propuestas) {
        supa.rpc("propuestas_mias").then(function (pr) {
          if (pr && pr.error) return;
          // "sábado 19 de septiembre"
          function f(d) { return d ? U.escrita(new Date(d + "T12:00:00"), { weekday: "long", day: "numeric", month: "long" }) : ""; }
          function salida(x) { return tx("la salida de las %1", x.hora || "") + (x.zona ? " (" + x.zona + ")" : ""); }
          on.propuestas((pr.data || []).map(function (x) {
            var t;
            if (x.tipo === "reserva") t = x.hora ? tx("Agendar %1 para %2 el %3 a las %4", x.servicio || tx("un servicio"), x.perro, f(x.fecha), x.hora) : tx("Agendar %1 para %2 el %3", x.servicio || tx("un servicio"), x.perro, f(x.fecha));
            else if (x.tipo === "reprogramar") t = tx("Pasar %1 de %2 del %3 al %4", x.servicio || tx("el servicio"), x.perro, f(x.fecha_antes), f(x.fecha));
            else if (x.tipo === "salida") t = x.dias && x.dias.length ? tx("Sumar a %1 a %2 estos días: %3", x.perro, salida(x), x.dias.map(function (d) { return U.escrita(new Date(2024, 0, d), { weekday: "long" }); }).join(", ")) : tx("Sumar a %1 a %2 todos los días", x.perro, salida(x));
            else t = x.modo === "hoy" ? tx("Pasar a %1 a %2 solo el %3", x.perro, salida(x), f(x.fecha)) : tx("Pasar a %1 a %2 desde el %3", x.perro, salida(x), f(x.fecha));
            return { id: x.id, tipo: x.tipo, texto: t };
          }));
        });
      }
      // Catálogo de servicios del negocio (para pedir baño/guardería/corte/etc.).
      if (on.servicios && s.negocioId) {
        todas(function () { return supa.from("servicios").select("id,nombre,tipo,duracion_min,modelo_cobro,descripcion,tarifas(precio)").eq("negocio_id", s.negocioId).eq("activo", true).order("tipo").order("id"); }).then(function (svr) {
          if (!U.leida(on, "servicios", svr)) return;
          var svs = (svr.data || []).map(function (r) {
            return { id: r.id, nombre: r.nombre || "", tipo: r.tipo || "paseo", minutos: r.duracion_min || 0, precio: precioDe(r), modelo: r.modelo_cobro || "", descripcion: r.descripcion || "" };
          });
          on.servicios(svs);
        });
      }
    });
  }

  load();
  window.addEventListener("supa:refresh", load);
  window.addEventListener("isla:refresh", load); // Byte's island, before a notice (lib/isla.js)
  return function (next) {
    if (!next || next.paseo === paseo) return;
    paseo = next.paseo;
    if (fotos.some(function (f) { return f.paseoId === paseo && !blobs[f.id]; })) mostrar();
  };
}
