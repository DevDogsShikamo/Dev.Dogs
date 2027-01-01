// Login/signup/re-consent/acceptance submitter AND session reporter; also the account flows (forgot/new/change
// password, change email) and the live policy re-check ("watch"). Lives on the login/signup/gate pages
// (Custom components in the shell do NOT mount in Muten, so the session bridge
// must run from a page). On auth success it loads the profile and reports the
// full session (rol + negocio) into the auth store via on(session).
function mount(el, inputs, on) {
  var tx = globalThis.__ddUtils.tx;
  el.style.display = "none";
  var supa = globalThis.__supa;
  var last = inputs.nonce, entrando = false;
  if (inputs.mode === "login") { // one request at a time, however many times Enter is pressed
    var fallo = on.failed;
    on = Object.assign({}, on, { failed: function (m) { entrando = false; fallo(m); } });
  }

  function mapRol(r) {
    return r === "EMPRESA" ? "empresa" : "paseador";
  }

  // The current policy version this user has not accepted ("" / null = up to date): the login check and the
  // live re-check of an open session ("watch") ask the same RPC.
  function pendingPolicy() {
    return supa.rpc("consentimiento_pendiente");
  }

  // The start screen again (public/boot.js) until the page this opens has its data.
  function abrir(s) { if (globalThis.__ddCarga) globalThis.__ddCarga(); on.session(s); }

  // Load profile + negocio, then push the full session into the store ONLY once the role is known:
  // a logged-in state with an empty rol matches no portal guard, so the guard chain in app.muten
  // (/login -> /app -> /empresa -> /cliente -> /login) cycled until the stack overflowed.
  function reportSession(user) {
    var meta = user.user_metadata || {};
    var name = meta.nombre || meta.full_name || meta.name || (user.email || "").split("@")[0] || "";
    supa.from("profiles").select("rol,negocio_id,nombre").eq("id", user.id).maybeSingle().then(function (pr) {
      if (pr && pr.error) return on.failed(tx("No pudimos cargar tu perfil. Intenta de nuevo."));
      // The name the user keeps in its profile (Mis datos) wins over the sign-up metadata or the e-mail.
      if (pr && pr.data && pr.data.nombre) name = pr.data.nombre;
      var rol = (pr && pr.data && pr.data.rol) || "";
      var nid = (pr && pr.data && pr.data.negocio_id) || "";
      // A session without a profile (first Google login, failed provisioning) opens only /completar-registro:
      // sinPerfil closes every portal guard and the chain ends there, so no empty-rol state can cycle.
      // A profile without a business (removed from it, or it left: miembro_dar_de_baja / miembro_salir) lands there
      // too, with baja set: it can join a business again with a new invitation or open its own.
      if (!rol || !nid) return abrir({ loggedIn: true, userId: user.id, userName: name, rol: "", negocioId: "", isOwner: false, politica: "", sinPerfil: true, aceptacion: "", negocioNombre: "", baja: !!rol, identidad: "", identidadGracia: "" });
      // A current policy version the user has not accepted only shows the notice bar (acceptance covers later
      // changes); a pending role notice or business terms (aceptacion_pendiente) closes the portal guards and the
      // chain ends at /aceptar-condiciones. An unverified document (mi_verificacion, outside the grace period) closes
      // them too and the chain ends at /mis-datos. Fail closed: without all three answers no session is reported.
      Promise.all([pendingPolicy(), supa.rpc("aceptacion_pendiente"), supa.rpc("mi_verificacion")]).then(function (r) {
        var cp = r[0], ap = r[1], vr = r[2];
        if (cp.error) return on.failed(tx("No pudimos verificar la política de datos. Intenta de nuevo."));
        if (ap.error) return on.failed(tx("No pudimos verificar las condiciones del servicio. Intenta de nuevo."));
        if (vr.error || !vr.data) return on.failed(tx("No pudimos verificar tu documento. Intenta de nuevo."));
        var pend = ap.data || {};
        var s = { loggedIn: true, userId: user.id, userName: name, rol: rol, negocioId: nid, isOwner: false, politica: cp.data || "", sinPerfil: false, aceptacion: pend.tipo || "", negocioNombre: pend.negocio_nombre || "", baja: false, identidad: vr.data.estado, identidadGracia: vr.data.gracia_hasta || "" };
        // owner_id === el usuario → es el JEFE (dueño) del negocio; si no, es empleado de gestión.
        supa.from("negocios").select("owner_id,nombre").eq("id", nid).maybeSingle().then(function (ng) {
          var n = (ng && ng.data) || {};
          s.isOwner = n.owner_id === user.id;
          s.negocioNombre = n.nombre || s.negocioNombre;
          abrir(s);
        }).catch(function () { abrir(s); });
      }).catch(function () { on.failed(tx("No pudimos verificar la política de datos. Intenta de nuevo.")); });
    }).catch(function () { on.failed(tx("No pudimos cargar tu perfil. Intenta de nuevo.")); });
  }

  // Re-consent from /aceptar-politica: record the current version, then report the session again
  // (nothing pending now), which opens the portal of the role.
  function accept(inp) {
    supa.rpc("consentimiento_aceptar", { p_politica: inp.politica }).then(function (r) {
      if (r.error) return on.failed(failMsg(r.error, tx("No pudimos registrar tu aceptación. Intenta de nuevo.")));
      return supa.auth.getSession().then(function (g) {
        var user = g.data && g.data.session && g.data.session.user;
        user ? reportSession(user) : on.failed(tx("Tu sesión terminó. Vuelve a iniciar sesión."));
      });
    }).catch(function () { on.failed(tx("No pudimos registrar tu aceptación. Intenta de nuevo.")); });
  }

  // /aceptar-condiciones: record the pending role notice or business terms, then report the session again
  // (the next pending item, or none: the portal of the role).
  function acceptCondiciones(inp) {
    supa.rpc("aceptacion_registrar", { p_tipo: inp.tipo, p_version: inp.version }).then(function (r) {
      if (r.error) return on.failed(failMsg(r.error, tx("No pudimos registrar tu aceptación. Intenta de nuevo.")));
      return supa.auth.getSession().then(function (g) {
        var user = g.data && g.data.session && g.data.session.user;
        user ? reportSession(user) : on.failed(tx("Tu sesión terminó. Vuelve a iniciar sesión."));
      });
    }).catch(function () { on.failed(tx("No pudimos registrar tu aceptación. Intenta de nuevo.")); });
  }

  // The server refuses a policy version that is not the current one (politica_invalida).
  // Profile RPCs raise perfil_existente / datos_invalidos too (provision_negocio). An error of the server always has a
  // code: without one, the answer never came.
  function failMsg(e, fallback) {
    var m = e.message;
    if (/politica_invalida/.test(m || "")) return tx("La política cambió. Recarga la página y vuelve a aceptarla.");
    if (/version_invalida/.test(m || "")) return tx("El documento cambió. Recarga la página y vuelve a leerlo.");
    if (/perfil_existente/.test(m || "")) return tx("Esta cuenta ya tiene un perfil.");
    if (/documento_invalido/.test(m || "")) return tx("Revisa tu documento: la cédula lleva de 5 a 10 dígitos; el PPT, hasta 8 dígitos; la CE o el pasaporte, letras y números.");
    if (/documento_bloqueado/.test(m || "")) return tx("Este documento no se puede registrar. Si crees que es un error, escribe a soporte.");
    if (/autorizacion_doc_invalida/.test(m || "")) return tx("La autorización del documento cambió. Recarga la página y vuelve a aceptarla.");
    if (/datos_invalidos/.test(m || "")) return tx("Revisa tus datos: el nombre es obligatorio y admite hasta 100 caracteres.");
    return e.code ? fallback : tx("No pudimos conectar. Revisa tu conexión e intenta de nuevo.");
  }

  // Alta de negocio (empresa o paseador independiente) por RPC: el servidor crea el
  // negocio y el perfil del usuario como su dueño. Ya no hay INSERT directo en profiles
  // ni negocios, y "Dueño" entra por /unirse con invitación (nunca desde el signup).
  function provision(inp, user) {
    supa.rpc("provision_negocio", { p_rol: mapRol(inp.rol), p_nombre: inp.nombre || "", p_negocio: inp.negocioNombre || "", p_telefono: inp.telefono || "", p_politica: inp.politica, p_doc_tipo: inp.docTipo || "", p_doc_numero: inp.docNumero || "", p_doc_autorizacion: inp.docAutorizacion || "" })
      .then(function (r) { r.error ? on.failed(failMsg(r.error, tx("No pudimos crear tu cuenta."))) : reportSession(user); })
      .catch(function () { on.failed(tx("No pudimos crear tu cuenta.")); });
  }

  // Canje de invitación: crea la cuenta y, con el código, queda asociada al negocio
  // con el rol de la invitación (redeem_invite exige que el correo sea el invitado). Luego setea el
  // nombre en su profile y reporta la sesión (la cadena de guards la rutea a su portal).
  function join(inp, user) {
    supa.rpc("redeem_invite", { p_codigo: (inp.codigo || "").trim(), p_politica: inp.politica, p_doc_tipo: inp.docTipo || "", p_doc_numero: inp.docNumero || "", p_doc_autorizacion: inp.docAutorizacion || "" }).then(function (r) {
      if (r.error) return on.failed(failMsg(r.error, tx("No pudimos validar la invitación.")));
      if (!r.data || !r.data.ok) {
        var e = r.data && r.data.error;
        return on.failed(e === "demasiados_intentos" ? tx("Demasiados intentos. Intenta de nuevo en 15 minutos.")
          : e === "perfil_existente" ? tx("Esta cuenta ya tiene un perfil.") : tx("Invitación inválida, vencida o para otro correo."));
      }
      var nombre = (inp.nombre || "").trim();
      if (nombre) {
        supa.from("profiles").update({ nombre: nombre }).eq("id", user.id)
          .then(function () { reportSession(user); }).catch(function () { reportSession(user); });
      } else {
        reportSession(user);
      }
    }).catch(function () { on.failed(tx("No pudimos validar la invitación.")); });
  }

  // Supabase Auth errors of the account flows, in Spanish; anything else gets the fallback of the flow.
  function authMsg(e, fallback) {
    var c = (e && e.code) || "", m = (e && e.message) || "";
    if ((e && e.status === 429) || /rate.?limit/i.test(c + " " + m)) return tx("Hiciste demasiadas solicitudes. Espera unos minutos e intenta de nuevo.");
    if (e && e.name === "AuthRetryableFetchError") return tx("No pudimos conectar. Revisa tu conexión e intenta de nuevo.");
    if (c === "invalid_credentials" || /invalid login credentials/i.test(m)) return tx("Correo o contraseña incorrectos.");
    if (c === "same_password") return tx("La nueva contraseña debe ser distinta de la actual.");
    if (c === "weak_password") return tx("La contraseña es muy débil: usa al menos 6 caracteres, una mayúscula y un número.");
    if (c === "email_exists" || c === "user_already_exists" || /already been registered/i.test(m)) return tx("Ese correo ya está en uso por otra cuenta.");
    if (c === "email_address_invalid" || /invalid format/i.test(m)) return tx("Escribe un correo válido.");
    if (c === "session_not_found" || c === "session_expired" || /session missing/i.test(m)) return tx("Tu sesión terminó. Vuelve a iniciar sesión.");
    return fallback;
  }

  // /nueva-clave without a valid link: Supabase answers the same whether or not the account exists, and so does the
  // dialog (no account enumeration). A right code fires PASSWORD_RECOVERY, which opens the form (__ddOnRecovery).
  function recover(inp) {
    var email = (inp.email || "").trim();
    globalThis.__ddPedirCodigo({
      correo: email, tipo: "recovery", listo: function () {},
      motivo: tx("Si existe una cuenta con %1, te enviamos un código. Revisa también la carpeta de spam.", email),
      enviar: function () { return supa.auth.resetPasswordForEmail(email, { redirectTo: globalThis.__ddWeb + "/nueva-clave" }); }
    });
  }

  // The code that confirms the email of a new account. enviado: signUp already mailed it.
  function confirmarCorreo(email, motivo, enviado, listo) {
    globalThis.__ddPedirCodigo({
      correo: email, tipo: "signup", motivo: motivo, listo: listo,
      enviar: function () { return supa.auth.resend({ type: "signup", email: email }); }
    }, enviado);
  }

  // /nueva-clave: sets the password on the recovery session, then reports the session like a login, so the
  // guard chain (policy, registration, removed from the business) applies as after any login.
  function nuevaClave(inp) {
    supa.auth.updateUser({ password: inp.pw }).then(function (r) {
      if (r.error) return on.failed(authMsg(r.error, tx("No pudimos guardar la contraseña. Pide otro código.")));
      reportSession(r.data.user);
    }).catch(function () { on.failed(tx("No pudimos guardar la contraseña. Intenta de nuevo.")); });
  }

  // /mis-datos: the current password is checked by signing in with it again (a wrong one changes nothing),
  // then the new one is set.
  function cambiarClave(inp) {
    var fail = tx("No pudimos cambiar la contraseña. Intenta de nuevo.");
    supa.auth.getUser().then(function (g) {
      var email = g.data && g.data.user && g.data.user.email;
      if (!email) return on.failed(tx("Tu sesión terminó. Vuelve a iniciar sesión."));
      return supa.auth.signInWithPassword({ email: email, password: inp.actual || "" }).then(function (s) {
        if (s.error) return on.failed(s.error.code === "invalid_credentials" || /invalid login credentials/i.test(s.error.message) ? tx("La contraseña actual no es correcta.") : authMsg(s.error, fail));
        return supa.auth.updateUser({ password: inp.pw }).then(function (u) {
          if (u.error) return on.failed(authMsg(u.error, fail));
          on.aviso(tx("Tu contraseña cambió. Úsala la próxima vez que inicies sesión."));
        });
      });
    }).catch(function () { on.failed(fail); });
  }

  // /mis-datos: Supabase mails a confirmation link (back to /login) and, with "secure email change", one to the
  // current address too; the address changes only once confirmed. It lives only in auth.users (mis_datos_exportar
  // reads it from there), so nothing else is updated here.
  function cambiarCorreo(inp) {
    var email = (inp.email || "").trim().toLowerCase(), fail = tx("No pudimos cambiar el correo. Intenta de nuevo.");
    supa.auth.updateUser({ email: email }, { emailRedirectTo: globalThis.__ddWeb + "/login" }).then(function (r) {
      if (r.error) return on.failed(authMsg(r.error, fail));
      on.aviso(tx("Te enviamos un enlace de confirmación a %1. Si también te llega un correo a tu dirección actual, confírmalo: el cambio se aplica cuando confirmes en ambas. Hasta entonces sigues entrando con tu correo actual.", email));
    }).catch(function () { on.failed(fail); });
  }

  function submit(inp) {
    if (!supa) return on.failed(tx("Cliente no disponible."));
    if (inp.mode === "nueva") return inp.pide ? recover(inp) : nuevaClave(inp);
    if (inp.mode === "cuenta") return inp.accion === "correo" ? cambiarCorreo(inp) : cambiarClave(inp);
    if (inp.mode === "condiciones") return acceptCondiciones(inp);
    // Signup and join need the accepted policy version (empty until the policy is accepted in the modal): without it
    // no account is created, so no profile-less user is left behind.
    if (inp.mode !== "login" && !inp.politica) return on.failed(tx("Acepta la Política de tratamiento de datos para continuar."));
    if (inp.mode === "aceptar") return accept(inp);
    // Every new account gives its identity document with the authorization to use it (identidad_guardar).
    if ((inp.mode === "signup" || inp.mode === "join" || inp.mode === "completar") && !inp.docAutorizacion) return on.failed(tx("Autoriza el uso de tu documento para continuar."));
    // /completar-registro: the user is already signed in (e.g. with Google) and only lacks the profile,
    // which the same RPCs as signup and /unirse create.
    if (inp.mode === "completar") {
      supa.auth.getSession().then(function (g) {
        var user = g.data && g.data.session && g.data.session.user;
        if (!user) return on.failed(tx("Tu sesión terminó. Vuelve a iniciar sesión."));
        inp.rol === "CODIGO" ? join(inp, user) : provision(inp, user);
      });
      return;
    }
    var email = (inp.email || "").trim().toLowerCase();
    if (inp.mode === "login") {
      if (entrando) return;
      entrando = true;
      on.enviando(true);
      supa.auth.signInWithPassword({ email: email, password: inp.pw })
        .then(function (res) {
          // Only the right password gets this answer: nobody can make DevDogs mail a stranger from here.
          if (res.error && res.error.code === "email_not_confirmed") {
            on.failed("");
            return confirmarCorreo(email, tx("Falta confirmar tu correo. Te enviamos un código a %1.", email), false, reportSession);
          }
          if (res.error) return on.failed(authMsg(res.error, tx("No pudimos iniciar tu sesión. Intenta de nuevo.")));
          reportSession(res.data.user);
        }).catch(function () { on.failed(tx("No pudimos iniciar tu sesión. Intenta de nuevo.")); });
      return;
    }
    // signup y join crean la cuenta primero; difieren en qué hacen después.
    var seguir = function (user) { inp.mode === "join" ? join(inp, user) : provision(inp, user); };
    // Someone may have registered this address first, with a password of theirs, and Supabase keeps it when the owner of
    // the mailbox signs up: the password typed here is saved again, or the account does not go on.
    var conClave = function (user) {
      supa.auth.updateUser({ password: inp.pw }).then(function (r) {
        if (r.error && r.error.code !== "same_password") return on.failed(authMsg(r.error, tx("No pudimos guardar tu contraseña. Intenta de nuevo.")));
        seguir(user);
      });
    };
    supa.auth.getSession().then(function (g) {
      // A second try after a wrong document or invitation: the account exists and is signed in, only its profile is missing.
      var s = g.data && g.data.session;
      if (s && s.user.email === email) return conClave(s.user);
      return supa.auth.signUp({ email: email, password: inp.pw, options: { data: { nombre: inp.nombre || "" } } }).then(function (res) {
        if (res.error) return on.failed(authMsg(res.error, tx("No pudimos crear tu cuenta.")));
        if (res.data.session) return seguir(res.data.user);
        // Email confirmation ON. Supabase answers the same for an address that has an account, and so does the dialog.
        on.failed("");
        confirmarCorreo(email, tx("Te enviamos un código a %1 para confirmar tu correo. Revisa también la carpeta de spam. Si ya tenías cuenta, inicia sesión.", email), true, conClave);
      });
    });
  }

  // Guest pages report a session that already exists: the return from Google lands on /login with the
  // session in the URL (supabase-js stores it before getSession resolves), or an earlier signup left a
  // session without a profile.
  if (supa && (inputs.mode === "login" || inputs.mode === "signup" || inputs.mode === "join")) {
    supa.auth.getSession().then(function (g) {
      var user = g.data && g.data.session && g.data.session.user;
      if (user) reportSession(user);
    });
  }

  // /nueva-clave opens its form only after a recovery code or link was accepted in this page load (PASSWORD_RECOVERY,
  // see authActions.ts). A link that was used, expired or opened in another browser is refused, with the reason.
  if (supa && inputs.mode === "nueva") {
    globalThis.__ddOnRecovery = function () { on.estado("listo"); };
    var conCodigo = /[?&]code=/.test(location.search), conError = /[?&#]error=/.test(location.search + location.hash);
    supa.auth.getSession().then(function (g) {
      var s = g.data && g.data.session;
      if (globalThis.__ddRecovery && s) return on.estado("listo");
      // The exchange announces itself just after the session is stored: give a fresh link a moment.
      setTimeout(function () { if (!globalThis.__ddRecovery) on.estado(conCodigo || conError ? "invalido" : "pedir"); }, conCodigo ? 3000 : 0);
    });
  }

  // Live policy and verification re-check (portals and /mis-datos): an open session whose accepted policy is no longer the current
  // one (a deploy published a new version) reports it, which shows the policy notice bar on the same page (no
  // redirect, no logout). One small RPC on focus, on visibility and every 5 minutes, only with a
  // stored session; installed once per page load (a later mount only refreshes the callback).
  if (supa && inputs.mode === "watch") {
    var w = globalThis.__ddPoliticaWatch;
    if (w) w.on = on;
    else {
      w = globalThis.__ddPoliticaWatch = { on: on, busy: false };
      // Also re-reads mi_verificacion: a session restored from storage (never reported by a login) gets its grace date,
      // and a grace period that ends while the session is open closes the portals. Errors change nothing.
      var check = function () {
        if (w.busy || document.visibilityState === "hidden" || !(globalThis.__ddUid && globalThis.__ddUid())) return;
        // Entering again (sign-in or restored session) within the 30 days takes back a pending deletion (cuenta_reactivar).
        var uid = globalThis.__ddUid();
        if (w.reactivado !== uid) {
          w.reactivado = uid;
          supa.rpc("cuenta_reactivar").then(function (r) {
            if (r && r.data === true) window.dispatchEvent(new CustomEvent("toast", { detail: tx("Reactivamos tu cuenta: ya no se eliminará.") }));
          });
        }
        w.busy = true;
        Promise.all([pendingPolicy(), supa.rpc("mi_verificacion")]).then(function (r) {
          w.busy = false;
          if (!r[0].error && r[0].data) w.on.politica(r[0].data);
          var v = r[1];
          if (!v.error && v.data && w.on.identidad) { w.on.gracia(v.data.gracia_hasta || ""); w.on.identidad(v.data.estado); }
        }, function () { w.busy = false; });
      };
      window.addEventListener("focus", check);
      document.addEventListener("visibilitychange", check);
      setInterval(check, 5 * 60 * 1000);
      check();
    }
  }

  return function (next) {
    if (next.nonce !== last && next.nonce > 0) { last = next.nonce; submit(next); }
  };
}
