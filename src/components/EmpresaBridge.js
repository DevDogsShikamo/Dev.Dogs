// Bridge de datos del portal EMPRESA — agrega sobre TODO el negocio (muchos
// paseadores y clientes). Monta una vez en el root del panel empresa; recarga en
// "supa:refresh". Lee globalThis.__supa en cada llamada (convención) y resuelve el
// negocio del auth store persistido (0 red), con fallback a getUser→profiles.
function mount(el, inputs, on) {
  var tx = globalThis.__ddUtils.tx;
  el.style.display = "none";

  // Sesión {uid, negocioId} desde el resolver central (authActions.ts). Ver globalThis.__ddSesion.
  function negocio() {
    return globalThis.__ddSesion().then(function (s) { return s.negocioId; });
  }

  // Whole lists past the 1000-row cap (U.pageAll): every query below ends its order in id.
  function todas(build) { return globalThis.__ddUtils.pageAll(build); }

  var idLeida = false;
  if (on.identidad) on.lectura("identidad", "");   // the form lives in the page: not known each time it opens
  function load(e) {
    var U = globalThis.__ddUtils, supa = globalThis.__supa;
    if (!supa) return;
    negocio().then(function (neg) {
      if (!neg) return;

      // Paseos de HOY del negocio → métricas + conteo por paseador (a booking the client cancelled, the monthly
      // charge of a plan, or a product of the shop, does not count). The independent walker's page has its own walks of today and does not ask for them.
      if (on.stats) todas(function () { return supa.from("prestaciones").select("cuidador_id,estado").eq("negocio_id", neg).eq("fecha", globalThis.__ddUtils.today()).neq("estado", "cancelado").is("detalle->>mensualidad", null).not("tipo", "in", "(comida,accesorio)").order("id"); }).then(function (res) {
        if (!U.leida(on, "hoy", res)) { U.leida(on, "paseadores", res); return; }
        var rows = res.data || [];
        var prog = 0, curso = 0, fin = 0, porCuidador = {};
        rows.forEach(function (r) {
          var e = r.estado;
          if (e === "programado") prog += 1;
          else if (e === "recibido" || e === "en_curso") curso += 1;
          else if (e === "finalizado") fin += 1;
          if (r.cuidador_id) porCuidador[r.cuidador_id] = (porCuidador[r.cuidador_id] || 0) + 1;
        });
        on.stats(rows.length, prog, curso, fin);

        // Paseadores del negocio + su carga de hoy.
        if (on.paseadores) {
          todas(function () { return supa.from("profiles").select("id,nombre,verificado,contactos(telefono),nomina(salario_fijo)").eq("negocio_id", neg).eq("rol", "paseador").order("nombre").order("id"); }).then(function (pr) {
            if (!U.leida(on, "paseadores", pr)) return;
            var ps = (pr.data || []).map(function (p) {
              return {
                id: p.id, nombre: p.nombre || "", telefono: (p.contactos && p.contactos.telefono) || "",
                salario: (p.nomina && p.nomina.salario_fijo) || 0, verificado: !!p.verificado, paseosHoy: porCuidador[p.id] || 0
              };
            });
            on.paseadores(ps);
          });
        }
      });

      // Clientes del negocio. El teléfono llega por `contactos` (RLS: solo el dueño); para los demás vuelve null.
      if (on.clientes) {
        todas(function () { return supa.from("profiles").select("id,nombre,contactos(telefono)").eq("negocio_id", neg).eq("rol", "cliente").order("nombre").order("id"); }).then(function (cr) {
          if (!U.leida(on, "clientes", cr)) return;
          var cs = (cr.data || []).map(function (c) { return { id: c.id, nombre: c.nombre || "", telefono: (c.contactos && c.contactos.telefono) || "" }; });
          on.clientes(cs);
        });
      }

      // Perros del negocio: lista (para el ABM del jefe) + total (KPI).
      if (on.perros || on.perrosTot) {
        todas(function () { return supa.from("perros").select("id,nombre,raza,tamano,conducta,tips,foto_at,sociabilidad,en_celo,enfermedad_contagiosa,certificado_salud,incompatibles").eq("negocio_id", neg).eq("activo", true).order("nombre").order("id"); }).then(function (dr) {
          if (!U.leida(on, "perros", dr)) return;
          var raw = dr.data || [];
          if (on.perrosTot) on.perrosTot(raw.length);
          if (on.perros) {
            var emit = function () {
              var r = globalThis.__ddUtils.perrosDe(raw);
              on.perros(r.perros);
              if (on.relaciones) on.relaciones(r.relaciones);
            };
            emit();
            // Profile photos come from the photo Worker after the list: shown again once they are cached.
            globalThis.__ddUtils.perroFotos(raw).then(function (n) { if (n) emit(); });
          }
        });
      }

      // Legal identity of the business (Ley 1480 art. 50 and 53): 0 or 1 row; only the owner edits it.
      if (on.identidad && !(idLeida && e && e.detail === "falta")) {   // a retry leaves alone what is being typed
        supa.from("negocio_identidad").select("razon_social,doc_tipo,doc_numero,direccion,telefono,correo").eq("negocio_id", neg).maybeSingle().then(function (ir) {
          if (!U.leida(on, "identidad", ir)) return;
          idLeida = true;
          on.identidad(ir.data ? [ir.data] : []);
        });
      }

      // Empleados de gestión (rol empresa) del negocio — la "oficina". Excluye al
      // propio jefe. Solo el jefe puede leer estos profiles (RLS is_owner). `permisos` solo lo lee el jefe.
      if (on.gestion) {
        globalThis.__ddSesion().then(function (s) {
          todas(function () { return supa.from("profiles").select("id,nombre,contactos(telefono),permisos!user_id(finanzas)").eq("negocio_id", neg).eq("rol", "empresa").order("nombre").order("id"); }).then(function (gr) {
            if (!U.leida(on, "gestion", gr)) return;
            var gs = (gr.data || []).filter(function (g) { return g.id !== s.uid; })
              .map(function (g) { return { id: g.id, nombre: g.nombre || "", telefono: (g.contactos && g.contactos.telefono) || "", finanzas: !!(g.permisos && g.permisos.finanzas) }; });
            on.gestion(gs);
          });
        });
      }

      // Dueños de cada perro (principal y co-dueños). RLS: solo el jefe lee perro_duenos; for the office it comes
      // empty, and the RPC gives it the principal owner of each dog (TASK-058).
      if (on.duenos) {
        todas(function () { return supa.from("perro_duenos").select("perro_id,dueno_id,rol,profiles!dueno_id(nombre),perros(nombre)").eq("estado", "activo").order("id"); }).then(function (dr) {
          if (dr.error || dr.data.length) return dr;
          return todas(function () { return supa.rpc("perro_duenos_nombres").order("perro_id"); });
        }).then(function (dr) {
          if (!U.leida(on, "duenos", dr)) return;
          on.duenos((dr.data || []).map(function (d) {
            return { id: d.dueno_id || "", perroId: d.perro_id, nombre: d.nombre || (d.profiles && d.profiles.nombre) || "", rol: d.rol || "principal", perro: d.perro || (d.perros && d.perros.nombre) || "" };
          }));
        });
      }

      // Reseñas del negocio, pendientes primero. RLS: solo el jefe las lee; para la oficina vuelve vacío.
      if (on.resenas) {
        todas(function () { return supa.from("resenas").select("id,rating,texto,publicar_nombre,estado,created_at,profiles!autor_id(nombre)").eq("negocio_id", neg).order("created_at", { ascending: false }).order("id"); }).then(function (rr) {
          if (!U.leida(on, "resenas", rr)) return;
          var rs = (rr.data || []).map(function (r) {
            return { id: r.id, autor: (r.profiles && r.profiles.nombre) || "", rating: r.rating, texto: r.texto || "", publicar: !!r.publicar_nombre, estado: r.estado || "", fecha: (r.created_at || "").slice(0, 10) };
          });
          rs.sort(function (a, b) { return (a.estado === "pendiente" ? 0 : 1) - (b.estado === "pendiente" ? 0 : 1); });
          on.resenas(rs);
        });
      }


      // Proposals the business sent in the last 30 days (TASK-030 D3): what, and the client's answer.
      if (on.propuestas) {
        supa.rpc("propuestas_negocio").then(function (pr) {
          if (pr && pr.error) return;
          var EST = { pendiente: tx("Esperando al cliente"), aprobada: tx("Aprobada"), rechazada: tx("Rechazada"), aplicada: tx("Aplicada") };
          var QUE = { reserva: function (q) { return tx("Agendar %1", q); }, reprogramar: function (q) { return tx("Cambiar fecha de %1", q); }, salida: function (q) { return tx("Sumar a %1", q); }, mover: function (q) { return tx("Pasar a %1", q); } };
          function f(d) { return d ? new Date(d + "T12:00:00").toLocaleDateString(globalThis.__ddUtils.local, { day: "2-digit", month: "2-digit" }) : ""; }
          on.propuestas((pr.data || []).map(function (x) {
            var que = x.tipo === "reserva" || x.tipo === "reprogramar" ? (QUE[x.tipo] || String)(x.servicio || tx("servicio")) : (QUE[x.tipo] || String)(x.grupo || "").trim();
            return { id: x.id, texto: x.perro + (x.fecha ? " · " + f(x.fecha) : "") + " · " + que, estado: EST[x.estado] || x.estado, cuando: (x.created_at || "").slice(0, 10) };
          }));
        });
      }
      // Zonas del negocio (para el picker de zona al crear/editar una salida/grupo) and its stored name (a rename shows
      // without a new login).
      if (on.zonas || on.negocio || on.cierres) {
        supa.from("negocios").select("zonas,nombre,cierres").eq("id", neg).single().then(function (nr) {
          if (on.zonas ? !U.leida(on, "zonas", nr) : nr.error) return;
          if (on.zonas) on.zonas((nr.data && nr.data.zonas) || []);
          if (on.cierres) on.cierres((nr.data && nr.data.cierres) || []);
          if (on.negocio && nr.data && nr.data.nombre) on.negocio(nr.data.nombre);
        });
      }

      // Catálogo de servicios del negocio (ABM del jefe: crear/editar/borrar).
      if (on.servicios) {
        todas(function () { return supa.from("servicios").select("id,nombre,tipo,duracion_min,modelo_cobro,descripcion,tarifas(precio,precio_mensual)").eq("negocio_id", neg).eq("activo", true).order("tipo").order("id"); }).then(function (sr) {
          if (!U.leida(on, "servicios", sr)) return;
          var svs = (sr.data || []).map(function (r) {
            var mensual = r.modelo_cobro === "mensual", t = r.tarifas || {};
            return { id: r.id, nombre: r.nombre || "", tipo: r.tipo || "paseo", duracion: r.duracion_min || 0, precio: mensual ? (t.precio_mensual || 0) : (t.precio || 0), modelo: mensual ? "mensual" : "por_uso", descripcion: r.descripcion || "" };
          });
          on.servicios(svs);
        });
      }

      // Invitaciones pendientes y vigentes: correo y vencimiento, nunca el código (solo existe su hash).
      if (on.invitaciones) {
        todas(function () { return supa.from("invitaciones").select("id,rol,email,estado,expires_at").eq("negocio_id", neg).eq("estado", "pendiente").gt("expires_at", new Date().toISOString()).order("created_at").order("id"); }).then(function (ir) {
          if (!U.leida(on, "invitaciones", ir)) return;
          on.invitaciones((ir.data || []).map(function (i) {
            return { id: i.id, rol: i.rol || "", email: i.email || "", estado: i.estado || "", vence: globalThis.__ddUtils.fechaDe(i.expires_at) };
          }));
        });
      }
    });
  }

  load();
  window.addEventListener("supa:refresh", load);
  // Código recién creado (data.ts invitarCrear): llega una vez y se entrega a la página para mostrarlo.
  window.addEventListener("invite:code", function (e) { if (on.codigoNuevo) on.codigoNuevo(e.detail); });
}
