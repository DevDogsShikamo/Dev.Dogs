// Foto del paseo (widget hoja, sin imports). Re-codifica la imagen en un canvas (el JPEG resultante
// no lleva EXIF/GPS), registra la foto con las prestaciones marcadas (RPC foto_registrar) y la sube
// al Worker de fotos con el token del usuario. Si la subida falla, la foto queda pendiente y se
// reintenta con el mismo id. Entradas: inputs(tags: @fotoTags) = perros marcados (el valor devuelto
// por mount es un updater: mantiene la lista al día). Eventos: on.uploaded({ url, pres }), pres = one of its walks (prestación).
// Dog profile photo: inputs(perro: @id) instead of tags. No registration: PUT /p/{perro} (the Worker asks
// perro_foto_autorizar), then "supa:refresh" so the bridges read the new perros.foto_at.
// Photo of the account: inputs(cuenta: "u") the person's own, "n" the logo of its business (PUT /u/{person}, /n/{negocio}).
// It is kept small: a person fills the square, a logo goes whole on white.
// Photo of a service or a product: inputs(servicio: @id), only its owner (PUT /s/{servicio}).
function mount(el, inputs, on) {
  var tx = globalThis.__ddUtils.tx;
  el.className = "dd-fotoup";

  var MAX_EDGE = 1600;       // lado mayor, px
  var LADO = 256;            // photo of an account: it is never drawn larger
  var MAX_BYTES = 1500000;   // por encima se recodifica a calidad 0.6
  var tags = ids(inputs);
  var para = null;           // the dogs ticked when the picker opened: the outing on screen may change under it
  var perro = (inputs && inputs.perro) || "";
  var cuenta = (inputs && inputs.cuenta) || "";
  var servicio = (inputs && inputs.servicio) || "";
  var pending = null;        // { id, blob, preview } tras un fallo reintentable
  var busy = false;

  var input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.style.display = "none";
  var btn = document.createElement("button");
  btn.type = "button";
  btn.className = "dd-fotoup-btn";
  el.appendChild(btn);
  el.appendChild(input);
  paint();

  function ids(i) { return ((i && i.tags) || []).map(function (t) { return t && t.id; }).filter(Boolean); }
  function toast(m) { globalThis.__ddUtils.toast(m); }
  function paint() {
    btn.disabled = busy;
    btn.textContent = busy ? tx("Subiendo…") : pending ? tx("Reintentar subida") : servicio ? tx("Subir foto") : cuenta === "n" ? tx("Cambiar logo") : perro || cuenta ? tx("Cambiar foto") : tx("Agregar foto");
  }
  function setBusy(v) { busy = v; paint(); }

  function jpeg(canvas, q) { return new Promise(function (ok) { canvas.toBlob(ok, "image/jpeg", q); }); }
  function encode(file) {
    return createImageBitmap(file, { imageOrientation: "from-image" }).then(function (bmp) {
      var k = Math.min(1, (servicio ? 1024 : MAX_EDGE) / Math.max(bmp.width, bmp.height));
      var c = document.createElement("canvas"), g = c.getContext("2d");
      if (cuenta) {
        k = Math[cuenta === "n" ? "min" : "max"](LADO / bmp.width, LADO / bmp.height);
        c.width = c.height = LADO;
        g.fillStyle = "#fff"; // a JPEG has no transparency: a logo cut out would be on black
        g.fillRect(0, 0, LADO, LADO);
        g.drawImage(bmp, (LADO - bmp.width * k) / 2, (LADO - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
      } else {
        c.width = Math.max(1, Math.round(bmp.width * k));
        c.height = Math.max(1, Math.round(bmp.height * k));
        g.drawImage(bmp, 0, 0, c.width, c.height);
      }
      if (bmp.close) bmp.close();
      return jpeg(c, 0.8).then(function (b) { return b && b.size > MAX_BYTES ? jpeg(c, 0.6) : b; });
    });
  }

  function registrar(tags) {
    return globalThis.__supa.rpc("foto_registrar", { p_prestaciones: tags }).then(function (res) {
      if (res && res.error) {
        var m = String(res.error.message || "");
        throw /demasiadas_fotos/.test(m) ? tx("Este paseo ya tiene 10 fotos")
          : /fuera_de_ventana/.test(m) ? tx("Solo se pueden subir fotos de hoy o ayer")
          : /estado_invalido/.test(m) ? tx("Inicia el paseo para subir fotos")
          : tx("No se pudo registrar la foto");
      }
      return res.data;
    });
  }

  // Resuelve con el estado HTTP (0 = sin red); nunca rechaza.
  function put(id, blob, p) {
    return globalThis.__supa.auth.getSession().then(function (r) {
      var t = r && r.data && r.data.session && r.data.session.access_token;
      if (!t) return 401;
      return fetch(globalThis.__ddFotos + "/" + p.ruta + "/" + id, { method: "PUT", headers: { authorization: "Bearer " + t, "content-type": "image/jpeg" }, body: blob })
        .then(function (res) { return res.status; });
    }).catch(function () { return 0; });
  }

  function send(p) {
    setBusy(true);
    return put(p.id, p.blob, p).then(function (status) {
      setBusy(false);
      if (status === 201) {
        pending = null; paint();
        if (p.ruta !== "f") { toast(p.ruta === "p" ? tx("Foto del perro actualizada") : tx("Foto actualizada")); globalThis.dispatchEvent(new CustomEvent("supa:refresh")); }
        if (on.uploaded) on.uploaded({ url: p.preview, pres: p.pres });
        return;
      }
      // 401, 5xx y sin red se reintentan con el mismo id; el resto no mejora con los mismos bytes.
      var retry = status === 0 || status === 401 || status >= 500;
      pending = retry ? p : null; paint();
      toast(status === 0 ? tx("Sin conexión. Toca Reintentar subida")
        : status === 401 ? tx("Tu sesión venció. Vuelve a entrar y toca Reintentar subida")
        : status === 413 ? tx("La foto es demasiado grande")
        : status === 415 || status === 422 ? tx("La foto no es válida")
        : status === 403 || status === 404 ? tx("No tienes permiso para subir esta foto")
        : tx("No se pudo subir la foto. Toca Reintentar subida"));
    });
  }

  btn.addEventListener("click", function () {
    if (busy) return;
    if (pending) return send(pending);
    para = tags;
    input.click();
  });

  input.addEventListener("change", function () {
    var file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    var dog = perro, cosa = servicio, marcados = para || tags; // the ones on screen may change while the picture is prepared
    para = null;
    if (!dog && !cuenta && !cosa && !marcados.length) { toast(tx("Marca al menos un perro en la foto")); return; }
    setBusy(true);
    encode(file)
      .then(function (blob) {
        if (!blob) throw tx("No se pudo preparar la foto");
        var de = cuenta ? globalThis.__ddSesion().then(function (s) { return cuenta === "n" ? s.negocioId : s.uid; }) : cosa ? Promise.resolve(cosa) : dog ? Promise.resolve(dog) : registrar(marcados);
        return de.then(function (id) { return { id: id, ruta: cuenta || (cosa ? "s" : dog ? "p" : "f"), pres: marcados[0], blob: blob, preview: URL.createObjectURL(blob) }; });
      })
      .then(function (p) { setBusy(false); return send(p); })
      .catch(function (e) { setBusy(false); toast(typeof e === "string" ? e : tx("No se pudo preparar la foto")); });
  });

  return function (next) { tags = ids(next); perro = (next && next.perro) || ""; servicio = (next && next.servicio) || ""; paint(); };
}
