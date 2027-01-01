// Data write side-effects (fire-and-forget) callable from Muten actions.
// Each persists to Supabase, then dispatches "supa:refresh" so the read bridges
// (DataBootstrap, etc.) re-read and update the stores reactively.
import { supa, toast, resolveSesion, signOut } from "./authActions";
import { onSynced, rpcOrQueue } from "./outbox";
import { copiarCodigo } from "./share";
import { politicaPayload } from "./politicaNegocio.js";
import { exigeConfirmacion, pedirConfirmacion } from "./confirmar";
import { tx } from "./t.js";

function refresh(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("supa:refresh"));
  }
}

// Ley 2480 de 2025 rejections (trg_prestacion_ley_kiara) and invalid legal data replace the generic message:
// they say what to change.
function errMsg(err: unknown, msg: string): string {
  const m = String((err as { message?: unknown }).message || "");
  if (m.indexOf("paseador_lleno") >= 0) return tx("Ese paseador ya tiene 8 perros en esa salida. La Ley 2480 de 2025 permite máximo 8 por paseador.");
  if (m.indexOf("perro_en_celo") >= 0) return tx("El perro está marcado en celo: no puede recibir servicios de paseo, guardería ni adiestramiento.");
  if (m.indexOf("perro_enfermo") >= 0) return tx("El perro está marcado con una enfermedad contagiosa: no puede recibir servicios de paseo, guardería ni adiestramiento.");
  if (m.indexOf("datos_invalidos") >= 0) return tx("Revisa los datos legales: algún campo no tiene un formato válido.");
  if (m.indexOf("politica_negocio_pendiente") >= 0) return tx("Antes de reservar o comprar, acepta las políticas de tu negocio: cierra sesión y vuelve a entrar para leerlas.");
  if (m.indexOf("politica_invalida") >= 0) return tx("Revisa las políticas: Requisitos y Responsabilidad son obligatorias y cada sección admite hasta 4000 caracteres.");
  if (m.indexOf("aviso_rol_pendiente") >= 0) return tx("Antes de reservar o comprar, acepta el aviso sobre quién presta el servicio: cierra sesión y vuelve a entrar.");
  if (m.indexOf("negocio_sin_identidad") >= 0) return tx("Tu negocio todavía no completó sus datos legales. Cuando lo haga podrás reservar y comprar.");
  if (m.indexOf("prestacion_no_asignable") >= 0) return tx("Ese servicio ya no se puede asignar: empezó, terminó o fue cancelado.");
  if (m.indexOf("reserva_no_cancelable") >= 0) return tx("Esta reserva ya no se puede cancelar desde la app: comunícate con tu negocio.");
  if (m.indexOf("reserva_no_reprogramable") >= 0) return tx("Esta reserva ya no se puede reprogramar desde la app: comunícate con tu negocio.");
  if (m.indexOf("fecha_ocupada") >= 0) return tx("Tu perro ya está en esa salida ese día: elige otra fecha.");
  if (m.indexOf("perro_con_historial") >= 0) return tx("Para dar de baja a este perro, pídeselo al negocio.");
  if (m.indexOf("motivo_invalido") >= 0) return tx("Elige una de las causas de rechazo.");
  if (m.indexOf("plan_existente") >= 0) return tx("Ese perro ya tiene un plan mensual activo de ese servicio.");
  if (m.indexOf("salida_pendiente") >= 0) return tx("Antes de salir del negocio paga lo que debes y espera a que termine cualquier paseo en curso.");
  if (m.indexOf("dueno_no_puede_salir") >= 0) return tx("Eres el dueño del negocio: no puedes salir de él.");
  if (m.indexOf("dueno_invalido") >= 0) return tx("Esa persona no es cliente de tu negocio.");
  if (m.indexOf("perros_tope") >= 0) return tx("Llegaste al máximo de 20 perros. Si necesitas registrar otro, pídeselo a tu negocio.");
  if (m.indexOf("solicitudes_tope") >= 0) return tx("Ya tienes 10 solicitudes sin responder: espera nuestra respuesta antes de enviar otra.");
  if (m.indexOf("perro_invalido") >= 0) return tx("Revisa los datos del perro: el nombre es obligatorio (máximo 80 caracteres) y las indicaciones admiten hasta 1000.");
  if (m.indexOf("recogida_invalida") >= 0) return tx("El punto de recogida no es válido: vuelve a usar tu ubicación (la nota admite hasta 120 caracteres).");
  if (m.indexOf("propuesta_duplicada") >= 0) return tx("Ya enviaste esa misma propuesta y el cliente aún no responde.");
  if (m.indexOf("propuesta_vencida") >= 0) return tx("Esa propuesta ya venció: la fecha pasó.");
  if (m.indexOf("propuesta_respondida") >= 0) return tx("Esa propuesta ya fue respondida.");
  if (m.indexOf("perro_sin_dueno") >= 0) return tx("Ese perro no tiene dueño registrado: no hay a quién enviarle la propuesta.");
  if (m.indexOf("perro_varias_salidas") >= 0) return tx("Este perro está en varias salidas: quítalo de una y agrégalo a la otra.");
  if (m.indexOf("requiere_aprobacion") >= 0) return tx("Ese cambio lo debe aprobar el dueño del perro.");
  if (m.indexOf("negocio_cerrado") >= 0) return tx("Ese día el negocio no presta servicio: elige otra fecha.");
  if (m.indexOf("cierre_solapado") >= 0) return tx("Ya hay días sin servicio en esas fechas: quítalos o elige otras.");
  if (m.indexOf("rango_invalido") >= 0) return tx("Revisa las fechas: desde hoy, la final igual o posterior a la inicial y menos de un año.");
  if (m.indexOf("dueno_soporte") >= 0) return tx("Eres dueño de un negocio: para cerrar tu cuenta escríbenos con una solicitud de Supresión.");
  if (m.indexOf("cuenta_pendiente") >= 0) return tx("Antes de eliminar tu cuenta deja todo al día: revisa la lista de pendientes en esta sección.");
  if (m.indexOf("plan_invalido") >= 0) return tx("Ese plan ya no está activo.");
  if (m.indexOf("plan_requerido") >= 0) return tx("Ese servicio es mensual: tu perro necesita un plan activo para esa fecha. Pídeselo a tu negocio.");
  if (m.indexOf("reserva_duplicada") >= 0) return tx("Tu perro ya tiene esa misma reserva ese día.");
  if (m.indexOf("cuidador_invalido") >= 0) return tx("Esa persona no trabaja en tu negocio.");
  if (m.indexOf("hora_invalida") >= 0) return tx("Revisa la hora: usa el formato HH:MM.");
  if (m.indexOf("incidente_invalido") >= 0) return tx("Elige el tipo de incidente y descríbelo con al menos 10 caracteres (máximo 2000).");
  return msg;
}

// Money, people and legal-data RPCs answer confirmacion_requerida until the session confirms an emailed code
// (confirmar.ts): the dialog asks for it and the same call runs again; cancelling re-reads the truth.
type Res = { error: unknown };
function conConfirmacion(llamar: () => PromiseLike<Res>, handler: (res: Res) => void): void {
  llamar().then(function (res) {
    if (res.error && exigeConfirmacion(res.error)) { pedirConfirmacion(function () { conConfirmacion(llamar, handler); }, refresh); return; }
    handler(res);
  });
}

// Handler de .then para escrituras: en ERROR avisa (toast) + revierte (refresh);
// en ÉXITO corre onOk (por defecto nada — el patch optimista ya refleja el cambio;
// pasar `refresh` cuando la escritura NO es optimista y hay que traer la verdad).
function done(msg: string, onOk?: () => void) {
  return function (res?: unknown): void {
    const err = res && (res as { error?: unknown }).error;
    if (err) { toast(errMsg(err, msg)); refresh(); return; }
    if (onOk) onOk();
  };
}

// ---- Catálogo de perros (schema v3) --------------------------------------
// Alta: resuelve el negocio del usuario (por su profile) y luego inserta el perro.
// tamano debe ser pequeno|mediano|grande o null (check constraint).
// The photo is not a field: it is uploaded through the photo Worker (FotoUpload, PUT /p/{perro}).
type PerroInput = { nombre?: string; raza?: string; tamano?: string; conducta?: string; tips?: string; sociabilidad?: string; celo?: boolean; contagio?: boolean; certificado?: string };

function perroFields(p: PerroInput): Record<string, unknown> {
  return {
    nombre: p.nombre || "",
    raza: p.raza || null,
    tamano: p.tamano ? p.tamano : null,
    conducta: p.conducta || null,
    tips: p.tips || null,
    sociabilidad: p.sociabilidad ? p.sociabilidad : null,
    en_celo: !!p.celo,
    enfermedad_contagiosa: !!p.contagio,
    certificado_salud: p.certificado || null,
  };
}

export function perroCrear(p: PerroInput): void {
  resolveSesion().then(function (s) {
    if (!s.negocioId) return;
    // Alta no es optimista (id lo genera el server): éxito → refresh trae la fila real.
    supa.from("perros").insert({ negocio_id: s.negocioId, ...perroFields(p) }).then(done(tx("No se pudo agregar el perro"), refresh));
  });
}

// Edición OPTIMISTA: el store ya se patcheó en la acción; en éxito no refrescamos
// (evita recargar todo), y solo si falla revertimos con refresh + toast.
export function perroActualizar(id: string, p: PerroInput): void {
  supa.from("perros").update(perroFields(p)).eq("id", id).then(done(tx("No se pudo guardar el perro")));
}

// Borrado OPTIMISTA (ya se quitó del store). El RPC (solo el jefe) da de baja el perro sin
// perder su historial y limpia agenda futura, grupos y relaciones de los demás; el refresh
// reconcilia el conteo. Si falla, el refresh revierte.
// The photo goes first: the database refuses to remove a dog marked with one (perro_con_foto) and only the Worker
// reaches R2. Always asked, also for a dog without a mark: it clears an object left by a confirm that never arrived.
export function perroEliminar(id: string): void {
  fotoBorrar(id).then(function (borrada) {
    if (!borrada) { toast(tx("No se pudo eliminar el perro")); refresh(); return; }
    supa.rpc("perro_eliminar", { p_id: id }).then(done(tx("No se pudo eliminar el perro"), refresh));
  });
}

// DELETE /p/{perro} (or /u/{person}, /n/{negocio}, /s/{servicio}) on the photo Worker with the user's token: the object and its mark;
// true when both are gone.
function fotoBorrar(id: string, ruta = "p"): Promise<boolean> {
  const fotos = (globalThis as Record<string, unknown>).__ddFotos as string;
  return supa.auth.getSession().then(function (r) {
    const tok = r.data.session?.access_token;
    if (!tok) return false;
    return fetch(fotos + "/" + ruta + "/" + id, { method: "DELETE", headers: { authorization: "Bearer " + tok } }).then((res) => res.ok);
  }).catch(() => false);
}
export function perroFotoQuitar(id: string): void {
  fotoBorrar(id).then(quitada);
}
function quitada(borrada: boolean): void {
  toast(borrada ? tx("Foto quitada") : tx("No se pudo quitar la foto"));
  if (borrada) refresh();
}
// The person's own photo ("u"), the logo of the business it owns ("n") or the photo of one of its services ("s"): TASK-059, TASK-060.
export function fotoCuentaQuitar(ruta: string, servicio: string): void {
  resolveSesion().then((s) => fotoBorrar((ruta === "s" ? servicio : ruta === "n" ? s.negocioId : s.uid) || "", ruta)).then(quitada);
}

// ---- Pickup point of a dog (M1, RPCs recogida_*) ----------------------------------------------------
// An active owner of the dog, or the owner or office of its business. Not optimistic: "dd:recogida" makes the
// Recogida Custom read the stored point again (rounded by the server) without reloading the whole portal.
function recogidaRecargar(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("dd:recogida"));
}
// "Usar mi ubicación actual": RecogidaBridge reads the device location once and hands it to the page.
export function recogidaUbicar(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("dd:ubicar"));
}
export function recogidaGuardar(perro: string, lat: string, lng: string, nota: string): void {
  const a = Number(lat), b = Number(lng), n = (nota || "").trim();
  if (!perro || lat === "" || lng === "" || !isFinite(a) || !isFinite(b)) { toast(tx("Primero usa tu ubicación actual")); return; }
  if (n.length > 120) { toast(tx("La nota admite hasta 120 caracteres")); return; }
  supa.rpc("recogida_guardar", { p_perro: perro, p_lat: a, p_lng: b, p_nota: n || null })
    .then(done(tx("No se pudo guardar el punto de recogida"), function () { toast(tx("Punto de recogida guardado")); recogidaRecargar(); }));
}
export function recogidaBorrar(perro: string): void {
  if (!perro) return;
  supa.rpc("recogida_borrar", { p_perro: perro })
    .then(done(tx("No se pudo quitar el punto de recogida"), function () { toast(tx("Punto de recogida quitado")); recogidaRecargar(); }));
}
// Opens the point on openstreetmap.org in a new tab, so whoever saved it can check it (no map inside the app in M1).
export function verEnMapa(lat: string, lng: string): void {
  const a = Number(lat), b = Number(lng);
  if (lat === "" || lng === "" || !isFinite(a) || !isFinite(b)) return;
  window.open("https://www.openstreetmap.org/?mlat=" + a + "&mlon=" + b + "#map=18/" + a + "/" + b, "_blank", "noopener");
}

// Co-dueños (solo el jefe): el RPC valida que el perro y el cliente sean del negocio.
export function coduenioAgregar(perroId: string, duenoId: string): void {
  if (!perroId || !duenoId) return;
  conConfirmacion(() => supa.rpc("coduenio_agregar", { p_perro: perroId, p_dueno: duenoId }), done(tx("No se pudo agregar el co-dueño"), refresh));
}
export function coduenioQuitar(perroId: string, duenoId: string): void {
  if (!perroId || !duenoId) return;
  conConfirmacion(() => supa.rpc("coduenio_quitar", { p_perro: perroId, p_dueno: duenoId }), done(tx("No se pudo quitar el co-dueño"), refresh));
}

// ---- People (F2): principal owner, removing people, leaving the business ----------------------
// The owner or office picks the one principal owner of a dog among the clients of the business; the previous one
// stays as co-owner. Only the principal buys in the Tienda (comprar_producto).
export function perroPrincipal(perroId: string, clienteId: string): void {
  if (!perroId || !clienteId) return;
  conConfirmacion(() => supa.rpc("perro_dueno_principal", { p_perro: perroId, p_cliente: clienteId }), done(tx("No se pudo cambiar el dueño principal"), refresh));
}
// The owner removes a walker, office employee or client: it loses the access, its history stays.
export function miembroBaja(userId: string): void {
  if (!userId) return;
  conConfirmacion(() => supa.rpc("miembro_dar_de_baja", { p_usuario: userId }),
    done(tx("No se pudo dar de baja"), function () { toast(tx("Listo: ya no tiene acceso a tu negocio. Su historial se conserva.")); refresh(); }));
}
// Account deletion (cuenta_eliminar): only from a clean account (cuenta_pendientes); a business owner goes through
// support. Accepted, the account is deactivated for 30 days and every session closes.
export function cuentaEliminar(): void {
  supa.rpc("cuenta_eliminar").then(function (res) {
    const m = String((res.error && res.error.message) || "");
    // 20261209120001: a verified identity confirms with a selfie, an unverified one with an emailed code.
    if (m.indexOf("reverificacion_pendiente") >= 0) { toast(tx("Estamos revisando tu selfie. Intenta de nuevo en un minuto.")); return; }
    if (m.indexOf("reverificacion_requerida") >= 0) {
      toast(tx("Para eliminar tu cuenta, confirma que eres tú con una selfie. Al volver, pulsa Eliminar de nuevo."));
      reverificarIdentidad();
      return;
    }
    if (res.error && exigeConfirmacion(res.error)) { pedirConfirmacion(cuentaEliminar, refresh); return; }
    if (res.error) { toast(errMsg(res.error, tx("No se pudo eliminar la cuenta"))); refresh(); return; }
    toast(tx("Tu cuenta se eliminará en 30 días. Si vuelves a entrar antes, la recuperas."));
    signOut(true);
  });
}
// The client ends his own monthly plan: it runs to the end of the month already charged (payments are in advance).
export function clientePlanCancelar(id: string): void {
  if (!id) return;
  supa.rpc("cliente_plan_cancelar", { p_plan: id })
    .then(done(tx("No se pudo cancelar el plan"), function () { toast(tx("Plan cancelado: sigue hasta fin de mes y no se renueva.")); refresh(); }));
}
// The client takes his dog out of a fixed outing; its next walks are removed and the business is notified.
export function clienteSalidaRetirar(grupo: string, perro: string): void {
  if (!grupo || !perro) return;
  supa.rpc("cliente_salida_retirar", { p_grupo: grupo, p_perro: perro })
    .then(done(tx("No se pudo retirar de la salida"), function () { toast(tx("Listo: tu perro salió de esa salida fija.")); refresh(); }));
}
// The signed-in walker, office employee or client leaves its business; then the session ends (device purged).
export function miembroSalir(): void {
  supa.rpc("miembro_salir").then(function (res) {
    if (res.error) { toast(errMsg(res.error, tx("No se pudo salir del negocio"))); return; }
    toast(tx("Saliste del negocio."));
    signOut(true);
  });
}

// ---- Relaciones entre perros (perros.incompatibles jsonb) -----------------
// Cada entrada: { id, nivel: 'cuidado'|'tolera'|'no_tolera', nota, motivo }. Simétrica.
// motivo: 'agresion'|'reactividad'|'tamano'|'celos'|'celo' (o "" sin definir).
type RelEntry = { id: string; nivel: string; nota: string; motivo?: string };

// Reemplaza (o elimina, si nivel === "") la relación de `dog` hacia `other`. The list is written back whole: a failed
// read stops here, or it would erase the other relations of the dog.
function relPut(dog: string, other: string, nivel: string, nota: string, motivo: string, sigue: () => void): void {
  const listo = done(tx("No se pudo actualizar la relación"), sigue);
  supa.from("perros").select("incompatibles").eq("id", dog).single().then(function (res) {
    if (res.error) { listo(res); return; }
    let lst: RelEntry[] = ((res.data && (res.data as { incompatibles?: RelEntry[] }).incompatibles) || []).slice();
    lst = lst.filter(function (e) { return e && e.id !== other; });
    if (nivel) lst.push({ id: other, nivel: nivel, nota: nota || "", motivo: motivo || "" });
    supa.from("perros").update({ incompatibles: lst }).eq("id", dog).then(listo);
  });
}

// Fija una relación entre A y B (mismo nivel+nota+motivo en ambos extremos).
export function relacionSet(a: string, b: string, nivel: string, nota: string, motivo: string): void {
  if (!a || !b || a === b) return;
  const lvl = nivel || "cuidado";
  relPut(a, b, lvl, nota || "", motivo || "", function () { relPut(b, a, lvl, nota || "", motivo || "", refresh); });
}

// Elimina la relación entre A y B en ambos extremos.
export function relacionQuitar(a: string, b: string): void {
  if (!a || !b) return;
  relPut(a, b, "", "", "", function () { relPut(b, a, "", "", "", refresh); });
}

// ---- Servicios + precios del paseador (schema v3) -------------------------
// El paseador define su oferta: tipo, nombre, duración y precio (por uso o mensual).
type ServicioInput = { nombre?: string; tipo?: string; duracion?: number; precio?: number; modelo?: string; descripcion?: string };

// El precio vive en `tarifas`, no en `servicios`: crear y editar pasan por el RPC servicio_guardar (solo el dueño).
function servicioGuardar(id: string | null, s: ServicioInput, msg: string, onOk?: () => void): void {
  supa.rpc("servicio_guardar", {
    p_id: id, p_nombre: s.nombre || "", p_tipo: s.tipo || "paseo", p_duracion: s.duracion || 0,
    p_precio: Math.round(s.precio || 0), p_modelo: s.modelo === "mensual" ? "mensual" : "por_uso",
    p_descripcion: s.descripcion || "",
  }).then(done(msg, onOk));
}

export function servicioCrear(s: ServicioInput): void {
  servicioGuardar(null, s, tx("No se pudo agregar el servicio"), () => { toast(tx("Guardado. Ábrelo para ponerle una foto.")); refresh(); });
}

// Optimista (servicioUpd ya patcheó el store): éxito → nada; error → toast+revert.
export function servicioActualizar(id: string, s: ServicioInput): void {
  servicioGuardar(id, s, tx("No se pudo guardar el servicio"));
}

// Soft-delete OPTIMISTA (servicioDel ya lo quitó): éxito → nada; error → toast+revert.
export function servicioEliminar(id: string): void {
  supa.from("servicios").update({ activo: false }).eq("id", id).then(done(tx("No se pudo eliminar el servicio")));
}

// ---- Zonas de trabajo del negocio (negocios.zonas jsonb) ------------------
// Written back whole: a failed read stops here, or it would erase the other zones.
function zonasCambiar(cambio: (zonas: string[]) => string[]): void {
  const listo = done(tx("No se pudieron actualizar las zonas"), refresh);
  resolveSesion().then(function (s) {
    if (!s.negocioId) return;
    const neg = s.negocioId;
    supa.from("negocios").select("zonas").eq("id", neg).single().then(function (res) {
      if (res.error) { listo(res); return; }
      supa.from("negocios").update({ zonas: cambio((res.data as { zonas?: string[] }).zonas || []) }).eq("id", neg).then(listo);
    });
  });
}
export function zonaAgregar(nombre: string): void {
  if (nombre) zonasCambiar((zonas) => zonas.includes(nombre) ? zonas : [...zonas, nombre]);
}
export function zonaQuitar(nombre: string): void { zonasCambiar((zonas) => zonas.filter((z) => z !== nombre)); }

// ---- ABM de grupos (salidas: zona + hora + duración + servicio) -----------
type GrupoInput = { nombre?: string; zona?: string; hora?: number; minuto?: number; duracion?: number; servicio?: string; color?: string };

function grupoFields(g: GrupoInput): Record<string, unknown> {
  return {
    nombre: (g.nombre || "").trim(),
    zona: g.zona || null,
    hora: hhmm(g.hora || 8, g.minuto),
    duracion_min: g.duracion || 60,
    servicio_id: g.servicio ? g.servicio : null,
    color: g.color || "purple",
  };
}

export function grupoCrear(nombre: string, zona: string, hora: number, minuto: number, duracion: number, servicio: string, color: string): void {
  const g: GrupoInput = { nombre, zona, hora, minuto, duracion, servicio, color };
  resolveSesion().then(function (s) {
    if (!s.uid || !s.negocioId) return;
    supa.from("grupos").insert({ negocio_id: s.negocioId, cuidador_id: s.uid, activo: true, ...grupoFields(g) }).then(done(tx("No se pudo crear la salida"), refresh));
  });
}

// grupo_actualizar (owner/office) also re-stamps hour, service and price on the group's future walks.
export function grupoActualizar(id: string, nombre: string, zona: string, hora: number, minuto: number, duracion: number, servicio: string, color: string): void {
  supa.rpc("grupo_actualizar", {
    p_grupo: id, p_nombre: nombre || "", p_hora: hhmm(hora || 8, minuto), p_servicio: servicio || null,
    p_duracion: duracion || 60, p_zona: zona || "", p_color: color || "purple",
  }).then(done(tx("No se pudo guardar la salida"), refresh));
}

// Optimista (grupoDel ya lo quitó). grupo_eliminar deactivates the group and its memberships and deletes its
// future walks; the refresh brings the agenda in line.
export function grupoEliminar(id: string): void {
  supa.rpc("grupo_eliminar", { p_grupo: id }).then(done(tx("No se pudo eliminar la salida"), refresh));
}

// A dog joins a group (or changes its days): d1..d7 = Monday..Sunday; all seven = every day.
// Joining a fixed outing (or changing its weekdays) and moving a dog to another outing go to the client as a proposal
// he approves (propuesta_crear, TASK-030 D3); a dog with no owner is applied at once.
function propuestaHecha(errMsgTxt: string) {
  return function (res: { error?: unknown; data?: unknown }): void {
    if (res.error) { toast(errMsg(res.error, errMsgTxt)); refresh(); return; }
    const estado = (res.data as { estado?: string } | null)?.estado;
    toast(estado === "aplicada" ? tx("Listo.") : tx("Enviado al cliente: el cambio se hace cuando lo apruebe."));
    refresh();
  };
}

export function grupoAgregarPerro(grupo: string, perro: string, d1: boolean, d2: boolean, d3: boolean, d4: boolean, d5: boolean, d6: boolean, d7: boolean): void {
  if (!grupo || !perro) { toast(tx("Elige el perro")); return; }
  const dias = [d1, d2, d3, d4, d5, d6, d7].map(function (on, i) { return on ? i + 1 : 0; }).filter(Boolean);
  if (!dias.length) { toast(tx("Elige al menos un día")); return; }
  supa.rpc("propuesta_crear", { p_tipo: "salida", p_perro: perro, p_grupo: grupo, p_dias: dias.length === 7 ? null : dias })
    .then(propuestaHecha(tx("No se pudo agregar el perro a la salida")));
}

// The dog leaves the group: its future walks of that group are deleted.
export function grupoQuitarPerro(grupo: string, perro: string): void {
  supa.rpc("grupo_quitar_perro", { p_grupo: grupo, p_perro: perro }).then(done(tx("No se pudo quitar el perro de la salida"), refresh));
}

// A booking without a group (bath, daycare...) gets its assignee; prestacionTomar = the signed-in owner takes it.
export function prestacionAsignar(id: string, cuidador: string): void {
  if (!id || !cuidador) return;
  supa.rpc("prestacion_asignar", { p_id: id, p_cuidador: cuidador }).then(done(tx("No se pudo asignar el servicio"), refresh));
}
export function prestacionTomar(id: string): void {
  resolveSesion().then(function (s) { if (s.uid) prestacionAsignar(id, s.uid); });
}

// ---- Drag & drop de grupos (RPCs en migration_grupos.sql) ----------------
// Mover un perro a otro grupo: modo 'siempre' (membresía recurrente + regenera)
// o 'hoy' (solo esa fecha).
export function moverPerro(perro: string, grupo: string, modo: string, fecha: string): void {
  supa.rpc("propuesta_crear", { p_tipo: "mover", p_perro: perro, p_grupo: grupo, p_modo: modo, p_fecha: fecha }).then(propuestaHecha(tx("No se pudo mover el perro")));
}

// Cambiar la hora de un grupo entero (arrastrarlo a otra franja).
export function grupoSetHora(grupo: string, hora: string, fecha: string): void {
  supa.rpc("grupo_set_hora", { p_grupo: grupo, p_hora: hora, p_fecha: fecha }).then(done(tx("No se pudo cambiar la hora"), refresh));
}

// ---- Días sin servicio del negocio (negocios.cierres): el dueño de una empresa o el paseador independiente ------
// Cancelan los paseos editables de esos días y bloquean reservas; quitar uno los devuelve (negocio_cierre_*).
export function vacacionAgregar(desde: string, hasta: string, nota: string): void {
  if (!desde || !hasta) return;
  supa.rpc("negocio_cierre_agregar", { p_desde: desde, p_hasta: hasta, p_nota: nota || "" }).then(done(tx("No se pudo agregar el descanso"), refresh));
}

export function vacacionQuitar(desde: string): void {
  supa.rpc("negocio_cierre_quitar", { p_desde: desde }).then(done(tx("No se pudo quitar el descanso"), refresh));
}

// ---- Horario laboral del paseador (profiles.horario jsonb) ----------------
// dias = ["lun",...]; franjas = [["07:00","12:00"], ...] (2ª opcional). Horas como número (7 → "07:00").
// Clamped so a typed value never stores an impossible time (the grupos insert has no DB check on hora).
export function hhmm(h: number, m = 0): string {
  const two = (v: number, max: number) => String(Math.min(max, Math.max(0, Math.floor(v) || 0))).padStart(2, "0");
  return two(h, 23) + ":" + two(m, 59);
}
export function horarioGuardar(dias: string[], f1d: number, f1h: number, f2on: boolean, f2d: number, f2h: number): void {
  const franjas: string[][] = [[hhmm(f1d), hhmm(f1h)]];
  if (f2on) franjas.push([hhmm(f2d), hhmm(f2h)]);
  resolveSesion().then(function (s) {
    if (!s.uid) return;
    supa.from("profiles").update({ horario: { dias: dias, franjas: franjas } }).eq("id", s.uid).then(done(tx("No se pudo guardar el horario"), refresh));
  });
}

// Reprogramar una ocurrencia desde el calendario (arrastrar un bloque):
// modo 'siempre' (misma fecha) cambia la hora recurrente; 'hoy' mueve esa ocurrencia (día/hora).
export function reprogramarBloque(grupo: string, fechaOld: string, fechaNew: string, hora: string, modo: string): void {
  supa.rpc("bloque_reprogramar", { p_grupo: grupo, p_fecha_old: fechaOld, p_fecha_new: fechaNew, p_hora: hora, p_modo: modo }).then(done(tx("No se pudo reprogramar"), refresh));
}

// ---- Modo paseo: el paseador ejecuta el paseo (optimista) -----------------
// `ids` = los ids de prestación del grupo, unidos por coma (el store los junta).
// La transición se refleja al instante en el store; el RPC persiste y, si falla,
// `done` avisa + refresca (revierte). Ver supabase/migration_paseo.sql.
function idsArr(ids: string): string[] {
  return (ids || "").split(",").filter(Boolean);
}
// Modo paseo: vía rpcOrQueue → si estás offline, se encola y sincroniza al volver
// la conexión (el store ya mostró el cambio optimista y persiste). Ver outbox.ts.
export function paseoIniciar(ids: string): void {
  const arr = idsArr(ids);
  if (!arr.length) return;
  rpcOrQueue("paseo_marcar", { p_ids: arr, p_estado: "en_curso" });
}
export function paseoFinalizar(ids: string, nota: string): void {
  const arr = idsArr(ids);
  if (!arr.length) return;
  rpcOrQueue("paseo_marcar", { p_ids: arr, p_estado: "finalizado", p_nota: nota || null });
}
export function perroNoSalio(presId: string, motivo: string): void {
  if (!presId) return;
  rpcOrQueue("paseo_no_salio", { p_id: presId, p_motivo: motivo || "" });
}

// ---- Gestión del negocio (portal EMPRESA) --------------------------------
// Legal identity of the business (Ley 1480 art. 50 lit. a and art. 53): owner only; the RPC validates and
// upserts the caller's own business. Clients read it in their portal.
export function negocioIdentidadGuardar(razon: string, tipo: string, numero: string, direccion: string, telefono: string, correo: string): void {
  conConfirmacion(() => supa.rpc("negocio_identidad_guardar", {
    p_razon_social: razon || "", p_doc_tipo: tipo || "", p_doc_numero: numero || "",
    p_direccion: direccion || "", p_telefono: telefono || "", p_correo: correo || "",
  }), done(tx("No se pudieron guardar los datos legales"), function () { toast(tx("Datos legales guardados")); refresh(); }));
}

// The public page of the business (owner only; the RPC validates it and makes its link): docs/sdd/TASK-060.md.
const PAGINA_ERR: Record<string, string> = {
  negocio_sin_identidad: tx("Antes de publicar, guarda los datos legales de tu negocio: la ley pide que te identifiques."),
  whatsapp_invalido: tx("Ese número de WhatsApp no es válido. Escríbelo con el indicativo del país."),
  instagram_invalido: tx("Ese usuario de Instagram no es válido."),
  texto_invalido: tx("Un texto es más largo de lo que cabe."),
};
export function negocioPaginaGuardar(publicada: boolean, titular: string, frase: string, presentacion: string, ciudad: string, direccion: string, whatsapp: string, instagram: string, aviso: string): void {
  supa.rpc("negocio_pagina_guardar", {
    p_publicada: publicada, p_titular: titular, p_frase: frase, p_presentacion: presentacion, p_ciudad: ciudad, p_direccion: direccion, p_whatsapp: whatsapp, p_instagram: instagram,
  }).then(function (r) {
    if (r.error) { toast(PAGINA_ERR[/negocio_sin_identidad|\w+_invalido/.exec(r.error.message)?.[0] ?? ""] ?? tx("No se pudo guardar tu página")); return; }
    toast(aviso);
    paginaReintentar();
  });
}
// The public page, the directory and its editor read again.
export function paginaReintentar(): void { window.dispatchEvent(new CustomEvent("dd:pagina")); }

// Policies of the business for its clients (owner only; the RPC validates and publishes version n+1, which its
// clients must accept before booking or buying again). The page validated the rows with politicaError.
export function negocioPoliticaPublicar(rows: unknown[]): void {
  supa.rpc("negocio_politica_publicar", { p_secciones: politicaPayload(rows) })
    .then(done(tx("No se pudieron publicar las políticas"), function () { toast(tx("Políticas publicadas: tus clientes deberán aceptarlas antes de su próxima reserva o compra.")); refresh(); }));
}

// Salario mensual fijo de un paseador empleado: vive en `nomina` (solo lo escribe el dueño).
export function paseadorSalario(id: string, salario: number): void {
  resolveSesion().then(function (s) {
    if (!s.negocioId) return;
    supa.from("nomina").upsert({ user_id: id, negocio_id: s.negocioId, salario_fijo: Math.max(0, Math.round(salario || 0)) }).then(done(tx("No se pudo actualizar el salario")));
  });
}

// Permiso de finanzas de un empleado de gestión (optimista: finanzasSet ya lo reflejó). Solo el dueño.
export function permisoFinanzas(userId: string, on: boolean): void {
  if (!userId) return;
  conConfirmacion(() => supa.rpc("permiso_finanzas_set", { p_user: userId, p_on: !!on }), done(tx("No se pudo cambiar el permiso"), refresh));
}

// Crea una invitación por RPC: el servidor genera el código (14 símbolos, solo se guarda su hash) y lo
// devuelve UNA vez. Se copia al portapapeles y se avisa a la página ("invite:code") para mostrarlo; no se
// guarda en ningún store. Código perdido = revocar y crear otra.
export function invitarCrear(rol: string, email: string): void {
  const correo = (email || "").trim();
  conConfirmacion(() => supa.rpc("invitacion_crear", { p_rol: rol, p_email: correo }), function (r) {
    const res = r as { data?: string; error?: { message?: string } | null };
    if (res.error || !res.data) { toast(/email_invalido/.test((res.error && res.error.message) || "") ? tx("El correo no es válido") : tx("No se pudo crear la invitación")); return; }
    copiarCodigo(res.data);
    window.dispatchEvent(new CustomEvent("invite:code", { detail: { codigo: res.data, email: correo.toLowerCase() } }));
    refresh();
  });
}

// The owner records that the business checked the identity document of one of its walkers in person ("Verificado
// por el negocio"). Optimistic: the store already shows it; a failure toasts and refreshes.
export function paseadorVerificar(id: string, on: boolean): void {
  if (!id) return;
  supa.rpc("paseador_verificar", { p_paseador: id, p_verificado: !!on }).then(done(tx("No se pudo cambiar la verificación")));
}

// The owner renames its business (1..100 characters, trimmed by the server). The refresh makes EmpresaBridge report
// the stored name to auth.negocioNombre, so the portal shows it without a new login.
export function negocioRenombrar(nombre: string): void {
  // nombre_invalido is also raised by other RPCs, so its message is chosen here.
  supa.rpc("negocio_renombrar", { p_nombre: nombre || "" }).then(function (res) {
    if (/nombre_invalido/.test(res.error?.message || "")) { toast(tx("El nombre del negocio debe tener entre 1 y 100 caracteres.")); refresh(); return; }
    done(tx("No se pudo cambiar el nombre del negocio"), avisar(tx("Nombre del negocio actualizado")))(res);
  });
}

// Revoca una invitación pendiente (el código deja de servir).
export function invitacionQuitar(id: string): void {
  supa.rpc("invitacion_revocar", { p_id: id }).then(done(tx("No se pudo revocar la invitación"), refresh));
}

// Asigna un paseador a una salida (grupos.cuidador_id) vía el RPC grupo_asignar: dueño u
// oficina, y el cuidador debe ser paseador del negocio o el dueño. The group's future programado walks get the
// new walker too; if one of them would give him a ninth dog the whole change is refused (paseador_lleno).
export function grupoAsignar(grupoId: string, cuidadorId: string): void {
  supa.rpc("grupo_asignar", { p_grupo: grupoId, p_cuidador: cuidadorId || null }).then(done(tx("No se pudo asignar el paseador"), refresh));
}

// ---- Cobros (empresa/jefe): marcar una prestación como cobrada (optimista) ----
// RPC cobro_marcar: solo el dueño; el server fija quién y cuándo (auth.uid() / now()).
export function cobroMarcar(id: string): void {
  if (!id) return;
  conConfirmacion(() => supa.rpc("cobro_marcar", { p_prestacion: id }), done(tx("No se pudo marcar cobrado"), () => window.dispatchEvent(new CustomEvent("cuenta:refresh"))));
}

// ---- Monthly plans (owner or finance office; RPCs in 20261029110001_mensualidades.sql) -----------------
// Activating charges the current month at once (fixed monthly charge), so the reads are refreshed.
export function planMensualActivar(perro: string, servicio: string): void {
  if (!perro || !servicio) return;
  supa.rpc("plan_mensual_activar", { p_perro: perro, p_servicio: servicio })
    .then(done(tx("No se pudo activar el plan mensual"), () => { toast(tx("Plan mensual activado: el mes en curso quedó cobrado")); refresh(); }));
}
// The plan ends at the end of the current month (the server's default).
export function planMensualCancelar(plan: string): void {
  if (!plan) return;
  supa.rpc("plan_mensual_cancelar", { p_plan: plan })
    .then(done(tx("No se pudo cancelar el plan mensual"), () => { toast(tx("Plan cancelado: termina al final del mes")); refresh(); }));
}

// ---- El CLIENTE registra su propio perro (RPC crear_mi_perro, SECURITY DEFINER)
// El cliente no puede crear la primera fila de perro_duenos por RLS (huevo-y-gallina),
// así que el server crea el perro bajo su negocio + lo enlaza como dueño principal,
// atómico. No es optimista (el id lo genera el server): en éxito refrescamos.
export function crearMiPerro(p: PerroInput): void {
  if (!p || !p.nombre || !p.nombre.trim()) { toast(tx("El perro necesita un nombre")); return; }
  supa.rpc("crear_mi_perro", {
    p_nombre: p.nombre,
    p_raza: p.raza || null,
    p_tamano: p.tamano || null,
    p_conducta: p.conducta || null,
    p_tips: p.tips || null,
    p_sociabilidad: p.sociabilidad || null,
  }).then(done(tx("No se pudo registrar el perro"), refresh));
}

// The principal owner removes a dog that never had a service (registered by mistake; RPC mi_perro_eliminar). Like
// perroEliminar, the photo goes first: the database refuses to remove a dog marked with one.
export function miPerroEliminar(id: string): void {
  if (!id) return;
  fotoBorrar(id).then(function (borrada) {
    if (!borrada) { toast(tx("No se pudo eliminar el perro")); refresh(); return; }
    supa.rpc("mi_perro_eliminar", { p_perro: id }).then(done(tx("No se pudo eliminar el perro"), avisar(tx("Perro eliminado"))));
  });
}

// The client edits its own dog (principal or co-owner; RPC mi_perro_actualizar): the same fields it sets when
// registering one. Heat, contagious disease, certificate and relations stay with the business.
export function miPerroActualizar(id: string, p: PerroInput): void {
  if (!id) return;
  if (!p || !p.nombre || !p.nombre.trim()) { toast(tx("El perro necesita un nombre")); return; }
  supa.rpc("mi_perro_actualizar", {
    p_perro: id, p_nombre: p.nombre, p_raza: p.raza || null, p_tamano: p.tamano || null,
    p_conducta: p.conducta || null, p_tips: p.tips || null, p_sociabilidad: p.sociabilidad || null,
  }).then(done(tx("No se pudo guardar el perro"), function () { toast(tx("Datos del perro guardados")); refresh(); }));
}

// ---- Reserva del CLIENTE ------------------------------------------------------
// El browser NUNCA manda precio ni tipo: el RPC reservar (valida que el perro sea del
// cliente y el servicio de su negocio) saca tipo, cuidador, hora y precio del catálogo/salida.
function reservar(perroId: string, servicioId: string, grupoId: string, fecha: string, errMsg: string): void {
  if (!perroId || !fecha) { toast(tx("Elige perro y fecha")); return; }
  supa.rpc("reservar", { p_perro: perroId, p_servicio: servicioId || null, p_grupo: grupoId || null, p_fecha: fecha }).then(done(errMsg, function () { toast(tx("Reserva confirmada.")); refresh(); }));
}

// Acopla su perro a una salida de paseo (el servicio es el de la salida).
export function reservarPaseo(perroId: string, servicioId: string, grupoId: string, fecha: string): void {
  reservar(perroId, servicioId, grupoId, fecha, tx("No se pudo reservar el paseo"));
}

// Pedir un SERVICIO cualquiera (baño, guardería, corte, vet…) sin salida; el negocio lo atiende.
export function reservarServicio(perroId: string, servicioId: string, fecha: string): void {
  reservar(perroId, servicioId, "", fecha, tx("No se pudo agendar el servicio"));
}

// ---- Reseñas ------------------------------------------------------------------
// El cliente deja o edita su reseña del negocio (el RPC exige un servicio finalizado); vuelve a pendiente.
export function resenaGuardar(rating: number, texto: string, publicar: boolean): void {
  resolveSesion().then(function (s) {
    if (!s.negocioId) return;
    supa.rpc("resena_guardar", { p_negocio: s.negocioId, p_rating: rating, p_texto: texto, p_publicar_nombre: !!publicar })
      .then(done(tx("No se pudo guardar la reseña"), avisar(tx("¡Gracias! Tu reseña quedará visible cuando el negocio la apruebe."))));
  });
}
// The author deletes its review of the business (and the owner's pending notice of it).
export function resenaBorrar(): void {
  resolveSesion().then(function (s) {
    if (!s.negocioId) return;
    supa.rpc("resena_borrar", { p_negocio: s.negocioId }).then(done(tx("No se pudo eliminar la reseña"), avisar(tx("Reseña eliminada"))));
  });
}
// El dueño aprueba o rechaza (optimista: la página ya cambió el estado; si falla, toast + refresh). Rechazar exige
// una de las cuatro causas fijas (ofensiva | datos_personales | no_relacionada | falsa_o_spam), que el autor ve.
export function resenaModerar(id: string, estado: string, motivo: string): void {
  supa.rpc("resena_moderar", { p_id: id, p_estado: estado, p_motivo: motivo || null }).then(done(tx("No se pudo moderar la reseña")));
}

// El cliente cancela un servicio programado de su perro antes de que empiece (RPC reserva_cancelar). Los cargos o
// avisos por cancelar los fija la política del negocio: la app no cobra nada por cancelar.
export function reservaCancelar(id: string): void {
  if (!id) return;
  supa.rpc("reserva_cancelar", { p_id: id })
    .then(done(tx("No se pudo cancelar la reserva"), function () { toast(tx("Reserva cancelada. Las condiciones de cancelación las fija tu negocio.")); refresh(); }));
}

// The client moves a booking of its dog to another day (RPC reserva_reprogramar: the cutoff of reserva_cancelar, the
// rules of reservar). The old one is cancelled and a new one booked; the business is notified.
export function reservaReprogramar(id: string, fecha: string): void {
  if (!id || !fecha) { toast(tx("Elige la nueva fecha")); return; }
  // fecha_invalida is also raised by the group RPCs, so its message is chosen here.
  supa.rpc("reserva_reprogramar", { p_prestacion: id, p_fecha: fecha }).then(function (res) {
    if (/fecha_invalida/.test(res.error?.message || "")) { toast(tx("Elige otra fecha: desde hoy, dentro del próximo año y antes de la hora de la salida.")); refresh(); return; }
    done(tx("No se pudo reprogramar la reserva"), avisar(tx("Reserva reprogramada. Las condiciones para cambiarla las fija tu negocio.")))(res);
  });
}

// ---- Incidents (Ley 2480 de 2025 arts. 15 and 16) and photo reports (Ley 1581 art. 7) ----------------
// incidente_reportar: the assigned walker on his walk of the last 7 days, or the owner/office on any dog of the
// business. On a walk the server marks its photos of that dog as evidence; the photo Worker then copies them out
// of the 30-day expiry (POST /retener). If that copy fails, the photos still last their 30 days.
// Through the outbox: a walker without signal reports anyway and it is sent when the connection returns. p_id is
// generated here, so a replay of the same report is stored once (the server returns the stored incident).
export function incidenteReportar(perro: string, prestacion: string, tipo: string, descripcion: string): void {
  if (!perro || !tipo) { toast(tx("Elige el perro y el tipo de incidente")); return; }
  rpcOrQueue("incidente_reportar", { p_perro: perro, p_prestacion: prestacion || null, p_tipo: tipo, p_descripcion: descripcion, p_id: crypto.randomUUID() });
}
onSynced("incidente_reportar", function (params, data) {
  toast(tx("Incidente reportado. Lo ven el negocio y los dueños del perro."));
  refresh();
  if (params.p_prestacion) retenerFotos(String(data || params.p_id));
});

// "Ver más" of the incident lists: IncidentesBridge appends the next page.
export function incidentesVerMas(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("incidentes:mas"));
}

// ponytail: one attempt, a failure is only announced; add a retry (POST /retener is idempotent) if it shows up.
function retenerFotos(incidente: string): void {
  const fotos = (globalThis as Record<string, unknown>).__ddFotos as string;
  supa.auth.getSession().then(function (r) {
    const tok = r.data.session?.access_token;
    if (!tok || !fotos) throw new Error("sin_sesion");
    return fetch(fotos + "/retener/" + incidente, { method: "POST", headers: { authorization: "Bearer " + tok } });
  }).then(function (res) {
    if (!res.ok) throw new Error(String(res.status));
  }).catch(function () {
    toast(tx("No se pudieron copiar las fotos del paseo como evidencia: siguen disponibles 30 días. Avísale al negocio."));
  });
}

// foto_reportar (active owners of a tagged dog): a photo that is not incident evidence is deleted; one that is
// stays only for the business owner and office. Either way it disappears from the client's view.
export function fotoReportar(id: string, motivo: string): void {
  if (!id || !motivo) return;
  supa.rpc("foto_reportar", { p_foto: id, p_motivo: motivo })
    .then(done(tx("No se pudo reportar la foto"), function () { toast(tx("Foto reportada: ya no se muestra.")); refresh(); }));
}

// ---- In-app notifications of the business (owner and office; NotificacionesBridge reads them) ----------
// A read mark is per user. The page marks it read at once; after the RPC, ok or not, the bridge re-reads the
// count and the list, which also undoes the optimistic mark when it failed.
function notifRefresh(msg: string) {
  return function (res?: unknown): void {
    done(msg)(res);
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("notificaciones:refresh"));
  };
}
export function notificacionLeer(id: string): void {
  if (!id) return;
  supa.rpc("notificacion_leer", { p_id: id }).then(notifRefresh(tx("No se pudo marcar la notificación")));
}
export function notificacionesLeerTodas(): void {
  supa.rpc("notificaciones_leer_todas").then(notifRefresh(tx("No se pudieron marcar las notificaciones")));
}
export function notificacionesVerMas(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("notificaciones:mas"));
}

// ---- Compra de PRODUCTO (comida / snack), solo el dueño principal del perro ----
// RPC comprar_producto: el server cobra precio del catálogo × cantidad (1..20) y la registra
// como prestación finalizada de hoy, así entra directo al estado de cuenta/reportes/cobros.
export function venderProducto(perroId: string, servicioId: string, cantidad: number): void {
  if (!perroId || !servicioId) { toast(tx("Elige producto y perro")); return; }
  const qty = Math.min(20, Math.max(1, Math.floor(cantidad) || 1));
  supa.rpc("comprar_producto", { p_perro: perroId, p_servicio: servicioId, p_cantidad: qty }).then(done(tx("No se pudo registrar la compra"), refresh));
}

// ---- Mis datos (Ley 1581): the signed-in user's own corrections and data-rights requests ----------
// Name: own-row profile update (RLS "profiles update self"; 1..100 characters, CHECK profiles_nombre_len).
// Phone: contacto_set. Request: solicitud_datos_crear (server timestamp and due date). Each re-reads on success.
function avisar(msg: string) {
  return function (): void { toast(msg); refresh(); };
}

export function miNombreGuardar(nombre: string): void {
  resolveSesion().then(function (s) {
    if (!s.uid) return;
    supa.from("profiles").update({ nombre: nombre.trim() }).eq("id", s.uid).then(done(tx("No se pudo guardar el nombre"), avisar(tx("Nombre actualizado"))));
  });
}

// Identity verification (option A, never blocks): didit-sesion opens a Didit session and returns its URL.
const DIDIT_ERR: Record<string, string> = {
  sin_documento: tx("Tu cuenta no tiene documento registrado."),
  ya_verificado: tx("Tu documento ya está verificado."),
  en_curso: tx("Ya abriste una verificación hace unos minutos. Termínala o intenta de nuevo en un rato."),
  didit_no_disponible: tx("El servicio de verificación no responde. Intenta más tarde."),
  soporte: tx("Este documento ya está verificado en otra cuenta. Si es tuyo, pide la revisión con una solicitud de Rectificación en Mis datos."),
  limite: tx("Llegaste al máximo de verificaciones por hoy. Intenta de nuevo mañana."),
  limite_mes: tx("Llegaste al máximo de verificaciones por este mes. Si necesitas otra, escríbenos con una solicitud en Mis datos."),
  cupo_agotado: tx("Por este mes no hay más verificaciones disponibles. Intenta de nuevo a partir del día 1 del próximo mes."),
};
// Mis datos: an account without a document (created before it was asked, or released by support) gives it here.
const DOC_ERR: Record<string, string> = {
  documento_invalido: tx("Revisa tu documento: la cédula lleva de 5 a 10 dígitos; el PPT, hasta 8 dígitos; la CE o el pasaporte, letras y números."),
  ya_registrado: tx("Tu cuenta ya tiene un documento registrado."),
  documento_bloqueado: tx("Este documento no se puede registrar. Si crees que es un error, escribe a soporte."),
};
// Reads again without a write: "Reintentar" (lecturas.store, reportes.store), and "Actualizar" while Didit reviews. The
// detail tells the loader of an editor (schedule, legal data) to leave alone what it already read.
export function recargarDatos(): void { window.dispatchEvent(new CustomEvent("supa:refresh", { detail: "falta" })); }
export function identidadRegistrar(tipo: string, numero: string, autorizacion: string): void {
  supa.rpc("identidad_registrar", { p_tipo: tipo, p_numero: numero, p_autorizacion: autorizacion }).then(function (r) {
    if (r.error) { toast(DOC_ERR[/documento_invalido|ya_registrado|documento_bloqueado/.exec(r.error.message)?.[0] ?? ""] ?? tx("No se pudo guardar el documento. Intenta de nuevo.")); return; }
    avisar(tx("Documento guardado. Ahora verifícalo."))();
  });
}
// facial: the optional face check (liveness + face match) on top of the document (SDD-5).
export function verificarIdentidad(facial: boolean): void {
  supa.functions.invoke("didit-sesion", { method: "POST", body: { facial: facial } }).then(async function (r) {
    if (r.data && r.data.url) { window.location.assign(r.data.url); return; }
    let code = "";
    try { code = (await (r.error as { context?: Response })?.context?.json())?.error ?? ""; } catch { code = ""; }
    toast(DIDIT_ERR[code] ?? tx("No pudimos iniciar la verificación. Intenta de nuevo."));
  });
}

// The selfie before deleting the account: Didit document + liveness + face match, back to /mis-datos.
function reverificarIdentidad(): void {
  supa.functions.invoke("didit-sesion", { method: "POST", body: { reverificar: true } }).then(async function (r) {
    // A moment to read the toast before leaving for Didit.
    if (r.data && r.data.url) { const url = r.data.url; setTimeout(function () { window.location.assign(url); }, 2500); return; }
    let code = "";
    try { code = (await (r.error as { context?: Response })?.context?.json())?.error ?? ""; } catch { code = ""; }
    toast(code === "en_curso" ? tx("Ya abriste una selfie hace unos minutos. Termínala o intenta de nuevo en un rato.")
      : code === "cupo_agotado" ? tx("Por este mes no hay más selfies disponibles. Puedes pedir la Supresión de la cuenta con una solicitud, sin selfie.")
      : DIDIT_ERR[code] ?? tx("No pudimos abrir la verificación. Intenta de nuevo."));
  });
}

export function miTelefonoGuardar(telefono: string): void {
  supa.rpc("contacto_set", { p_telefono: telefono.trim() }).then(done(tx("No se pudo guardar el teléfono"), avisar(tx("Teléfono actualizado"))));
}

export function solicitudDatosCrear(tipo: string, detalle: string): void {
  supa.rpc("solicitud_datos_crear", { p_tipo: tipo, p_detalle: detalle })
    .then(done(tx("No se pudo registrar la solicitud"), avisar(tx("Tu solicitud quedó registrada. Te responderemos dentro del plazo legal."))));
}

// ---- Propuestas (TASK-030 D3): the business proposes, the client approves ----------------------------------------
// The business proposes a booking for a client's dog on a date (a service, or an outing): nothing is booked until the
// client approves it.
export function propuestaReservar(perro: string, servicio: string, grupo: string, fecha: string): void {
  if (!perro || !fecha || (!servicio && !grupo)) { toast(tx("Elige perro, servicio o salida y fecha")); return; }
  supa.rpc("propuesta_crear", { p_tipo: "reserva", p_perro: perro, p_servicio: servicio || null, p_grupo: grupo || null, p_fecha: fecha })
    .then(propuestaHecha(tx("No se pudo enviar la propuesta")));
}
// The client answers: approving books it with his own rules (notice, policies, closures, capacity).
export function propuestaResponder(id: string, aprobar: boolean): void {
  supa.rpc("propuesta_responder", { p_id: id, p_aprobar: aprobar }).then(done(tx("No se pudo responder la propuesta"), function () {
    toast(aprobar ? tx("Listo: quedó agendado.") : tx("Propuesta rechazada."));
    refresh();
  }));
}
