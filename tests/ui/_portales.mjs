// The portals with an invented business (docs/sdd/TASK-047.md): no account, no staging, every name made up. The server is
// a few lines of PostgREST over the rows below; the clock of the page stops at AHORA, so the pictures do not age.
// By hand: `node tests/ui/_portales.mjs <carpeta> [empresa|oficina|paseador|independiente|cliente]` photographs every section.
import { mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { abrir, TAMANOS } from './_fotos.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
// A button by its name, with or without whose it is after it: 'Incidente' finds "Incidente de Thor" (docs/sdd/TASK-051.md, R-3).
export const llamado = (name) => (typeof name === 'string' ? new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(,| (de |a )?(?=[A-ZÁÉÍÓÚÑ])|$)`) : name)
export const HOY = '2026-09-15' // a Tuesday
const AHORA = `${HOY}T10:20:00-05:00`
const BASE = 'http://base.invalid', FOTOS = 'http://fotos.invalid'
const id = (tabla, n) => `${String(tabla).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`
const dia = (n) => new Date(Date.parse(`${HOY}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
const LETRAS = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab']

// ---- The business and its people. `n` = 1 the company, 2 the independent walker's. ----
const NEG = { 1: { id: id(1, 1), owner_id: id(2, 1), nombre: 'Patas al Parque', zonas: ['Usaquén', 'Chicó', 'Chapinero', 'Cedritos'], cierres: [{ desde: '2026-10-12', hasta: '2026-10-12', nota: 'Festivo' }] },
  2: { id: id(1, 2), owner_id: id(2, 9), nombre: 'Paseos de Camilo', zonas: ['Teusaquillo'], cierres: [] } }
const persona = (n, neg, rol, nombre, mas) => ({ id: id(2, n), negocio_id: NEG[neg].id, rol, nombre, contactos: { telefono: `+57 300 000 00${String(n).padStart(2, '0')}` }, verificado: false, nomina: null, permisos: null, horario: {}, ...mas })
const profiles = [
  persona(1, 1, 'empresa', 'Laura Gómez'), persona(9, 2, 'paseador', 'Camilo Rojas'),
  persona(2, 1, 'paseador', 'Santiago Ríos', { verificado: true, nomina: { salario_fijo: 1400000 } }), persona(3, 1, 'paseador', 'Valentina Mora', { nomina: { salario_fijo: 1300000 } }), persona(4, 1, 'paseador', 'Julián Peña'),
  persona(5, 1, 'empresa', 'Daniela Ortiz', { permisos: { finanzas: false } }),
  ...['Ana Torres', 'Carlos Medina', 'Diego Navarro', 'Isabel Cano', 'Marta Lucía Rincón', 'Nicolás Prieto', 'Paula Zamora', 'Ricardo Alfonso Villamizar'].map((n, i) => persona(20 + i, 1, 'cliente', n)),
  ...['Sofía León', 'Tomás Gil'].map((n, i) => persona(40 + i, 2, 'cliente', n)),
]
const PERROS = [ // name, breed, size, behaviour, owner, photo, business
  ['Rocky', 'Labrador', 'grande', 'energico', 20, 1], ['Nala', 'Criollo', 'mediano', 'tranquilo', 20, 0], ['Kira', 'Pastor alemán', 'grande', 'energico', 21, 1], ['Luna', 'Beagle', 'mediano', 'tranquilo', 22, 0],
  ['Max', 'Golden retriever', 'grande', 'sociable', 23, 1], ['Toby', 'Schnauzer', 'pequeno', 'reactivo', 23, 0], ['Coco', 'Poodle', 'pequeno', 'sociable', 24, 0], ['Bruno', 'Bulldog francés', 'pequeno', 'jalador', 25, 1],
  ['Lola', 'Border collie', 'mediano', 'energico', 26, 0], ['Simón', 'Criollo', 'mediano', 'tranquilo', 26, 0], ['Oreo', 'Shih tzu', 'pequeno', 'tranquilo', 27, 0], ['Trufa', 'Cocker spaniel', 'mediano', 'sociable', 27, 1],
  ['Mora', 'Criollo', 'mediano', 'sociable', 40, 0, 2], ['Canela', 'Dachshund', 'pequeno', 'energico', 41, 1, 2], ['Thor', 'Husky siberiano', 'grande', 'jalador', 41, 0, 2],
]
const perros = PERROS.map(([nombre, raza, tamano, conducta, , foto, neg = 1], i) => ({ id: id(3, i), negocio_id: NEG[neg].id, activo: true, nombre, raza, tamano, conducta, tips: i % 4 ? null : 'Pasa primero el portón y luego se le pone la correa.', foto_at: foto ? '2026-08-01T12:00:00Z' : null,
  sociabilidad: i % 3 ? 'bueno' : 'excelente', en_celo: false, enfermedad_contagiosa: false, certificado_salud: i % 5 ? '2026-06-20' : null, incompatibles: nombre === 'Toby' ? [{ id: id(3, 4), nivel: 'cuidado', motivo: 'reactividad', nota: 'Se gruñen por la pelota' }] : [] }))
const perro_duenos = PERROS.map(([, , , , dueno], i) => ({ id: id(8, i), perro_id: id(3, i), dueno_id: id(2, dueno), rol: 'principal', estado: 'activo', profiles: { nombre: profiles.find((p) => p.id === id(2, dueno)).nombre }, perros: perros[i] }))
const servicio = (n, neg, nombre, tipo, duracion_min, precio, mensual, descripcion = null, foto_at = null) => ({ id: id(5, n), negocio_id: NEG[neg].id, activo: true, nombre, tipo, duracion_min, descripcion, foto_at, modelo_cobro: 'por_uso', tarifas: { precio, precio_mensual: mensual } })
const servicios = [servicio(1, 1, 'Paseo grupal', 'paseo', 60, 20000, 320000), servicio(2, 1, 'Baño y cepillado', 'bano', 90, 45000, null, 'Con champú para piel sensible.'), servicio(3, 1, 'Guardería de día', 'guarderia', 480, 60000, null), servicio(5, 1, 'Concentrado adulto 3 kg', 'comida', 0, 72000, null, 'Pollo y arroz, para perros de más de un año.', '2026-08-01T12:00:00Z'), servicio(4, 2, 'Paseo de barrio', 'paseo', 60, 18000, 280000)]
const GRUPOS = [ // name, area, hour, colour, walker, dogs, days
  ['Salida Usaquén', 'Usaquén', '08:00', 'purple', 2, [0, 4, 5, 6], [1, 2, 3, 4, 5]], ['Salida Chicó', 'Chicó', '10:00', 'blue', 3, [2, 3, 8, 9], [1, 2, 3, 4, 5]], ['Salida Chapinero', 'Chapinero', '10:00', 'green', 4, [7, 10, 11], [1, 2, 4, 5]],
  ['Tarde Cedritos', 'Cedritos', '15:00', 'yellow', 2, [1, 6, 10], [1, 2, 3, 4, 5]], ['Tarde Rosales', 'Chicó', '16:30', 'purple', 0, [3, 9], [2, 4]],
  ['Mañana Teusaquillo', 'Teusaquillo', '09:30', 'purple', 9, [12, 13, 14], [1, 2, 3, 4, 5, 6], 2], ['Tarde Teusaquillo', 'Teusaquillo', '16:00', 'blue', 9, [12, 14], [1, 3, 5], 2],
]
const svcDe = (neg) => servicios.find((s) => s.negocio_id === NEG[neg].id)
const grupos = GRUPOS.map(([nombre, zona, hora, color, quien, miembros, dias, neg = 1], i) => ({ id: id(4, i), negocio_id: NEG[neg].id, activo: true, nombre, zona, hora, duracion_min: 60, color, servicio_id: svcDe(neg).id, cuidador_id: quien ? id(2, quien) : null, servicios: { nombre: svcDe(neg).nombre, tipo: 'paseo', modelo_cobro: svcDe(neg).modelo_cobro, tarifas: svcDe(neg).tarifas },
  grupo_membresias: miembros.map((p) => ({ perro_id: id(3, p), activo: true, recurrencia: { tipo: 'semanal', dias: dias.map((d) => LETRAS[d]) }, perros: { id: id(3, p), nombre: PERROS[p][0], foto_at: perros[p].foto_at } })) }))
const prestaciones = []
const prestacion = (neg, n, fecha, estado, tipo, detalle, svc, quien, grupo) => prestaciones.push({ id: id(6, prestaciones.length), negocio_id: NEG[neg].id, perro_id: id(3, n), fecha, estado, tipo, detalle, servicio_id: svc.id, cuidador_id: quien ? id(2, quien) : null, grupo_id: grupo ?? null, grupos: grupos.find((g) => g.id === grupo) ?? null,
  perros: perros[n], profiles: quien ? { nombre: profiles.find((p) => p.id === id(2, quien)).nombre } : null, servicios: { nombre: svc.nombre, duracion_min: svc.duracion_min }, cobros: { precio_aplicado: svc.tarifas.precio, cobrable: estado !== 'cancelado', cobrado: fecha < dia(-6) } })
for (let d = -34; d <= 21; d++) GRUPOS.forEach(([, zona, hora, , quien, miembros, dias, neg = 1], g) => {
  if (!dias.includes(new Date(`${dia(d)}T12:00:00Z`).getUTCDay())) return
  miembros.forEach((n, i) => {
    const pasado = d < 0 || (d === 0 && hora < '09:00'), ahora = d === 0 && hora >= '09:00' && hora < '10:20'
    const estado = pasado ? (d === -3 && i === 0 ? 'no_asistio' : 'finalizado') : ahora ? 'en_curso' : d === 2 && n === 3 ? 'cancelado' : 'programado'
    const marcas = pasado ? { hora_recibido: hora.replace(':00', ':04'), hora_entrega: hora.replace(/^\d\d:\d\d/, (h) => `${String(+h.slice(0, 2) + 1).padStart(2, '0')}:07`) } : ahora ? { hora_recibido: hora.replace(':00', ':05') } : {}
    prestacion(neg, n, dia(d), estado, 'paseo', { hora, duracion: 60, direccion: zona, ...marcas }, svcDe(neg), quien, id(4, g))
  })
})
prestacion(1, 0, dia(1), 'programado', 'bano', { hora: '14:00', duracion: 90 }, servicios[1], 0)
prestacion(1, 4, dia(3), 'programado', 'guarderia', { hora: '08:00', duracion: 480 }, servicios[2], 0)
const conFoto = prestaciones.filter((p) => p.perro_id === id(3, 0) && p.estado === 'finalizado').slice(-3)
const hace = (h) => new Date(Date.parse(AHORA) - h * 36e5).toISOString()
const T = {
  profiles, perros, perro_duenos, servicios, grupos, prestaciones,
  negocios: Object.values(NEG),
  negocio_identidad: [1].map((n) => ({ negocio_id: NEG[n].id, razon_social: n === 1 ? 'Patas al Parque SAS' : 'Camilo Rojas', doc_tipo: 'NIT', doc_numero: '900000000-0', direccion: 'Calle 100 # 10-10, Bogotá', telefono: '+57 300 000 0000', correo: 'hola@example.com' })),
  negocio_politicas: [],
  paseo_foto_perros: conFoto.map((p, i) => ({ foto_id: id(7, i), prestacion_id: p.id, perro_id: p.perro_id })),
  cobros: prestaciones.map((p) => ({ prestacion_id: p.id, negocio_id: p.negocio_id, ...p.cobros, confirmado_at: p.cobros.cobrado ? `${p.fecha}T20:00:00Z` : null, prestaciones: p })),
  suscripciones: [{ id: id(10, 1), negocio_id: NEG[1].id, perro_id: id(3, 4), servicio_id: servicios[0].id, estado: 'activa', inicio: '2026-07-01', fin: null, precio_mensual: 320000, perros: { nombre: 'Max' }, servicios: { nombre: 'Paseo grupal', tarifas: [{ precio_mensual: 320000 }] } }],
  resenas: [[5, 'Rocky llega feliz y cansado. Siempre avisan a la hora.', 'pendiente', 20], [4, 'Muy cumplidos con los horarios.', 'aprobada', 21], [5, 'Nos mandan fotos en cada salida.', 'aprobada', 23]].map(([rating, texto, estado, autor], i) => ({ id: id(11, i), negocio_id: NEG[1].id, autor_id: id(2, autor), rating, texto, publicar_nombre: true, estado, motivo_rechazo: null, created_at: hace(20 + i * 50), profiles: { nombre: profiles.find((p) => p.id === id(2, autor)).nombre } })),
  invitaciones: [{ id: id(12, 1), negocio_id: NEG[1].id, rol: 'paseador', email: 'nuevo.paseador@example.com', estado: 'pendiente', expires_at: '2026-09-20T12:00:00Z', created_at: hace(30) }],
  incidentes: [{ id: id(13, 1), negocio_id: NEG[1].id, tipo: 'lesion', descripcion: 'Se cortó una almohadilla con un vidrio en el parque. Se limpió y se avisó a su dueño.', created_at: hace(70), perros: { nombre: 'Kira' } }],
}
const notifs = [['reserva', 'Carlos Medina reservó un baño para Kira', 0.4], ['cancelacion', 'Diego Navarro canceló el paseo de Luna del jueves', 3], ['resena', 'Ana Torres dejó una reseña de 5 estrellas', 20], ['perro_nuevo', 'Trufa · Cocker spaniel', 60]].map(([tipo, resumen, h], i) => ({ id: id(14, i), tipo, resumen, ref_id: id(6, 1), created_at: hace(h), leida: i > 1 }))
const punto = (perro) => { const n = +perro.slice(-3); return { perro_id: perro, lat: 4.69 + (n % 5) * 0.006, lng: -74.05 + (n % 4) * 0.007, nota: n % 2 ? '' : 'Portería, torre 2' } }

// ---- Who signs in. ----
export const QUIEN = { empresa: 1, oficina: 5, paseador: 2, independiente: 9, cliente: 20 }
const rpc = (yo, negocio, tablas) => ({
  mi_verificacion: { estado: 'aprobado', gracia_hasta: null }, consentimiento_pendiente: '', aceptacion_pendiente: null, cuenta_reactivar: false,
  is_owner: NEG[1].owner_id === yo.id || NEG[2].owner_id === yo.id, has_finanzas: NEG[1].owner_id === yo.id || NEG[2].owner_id === yo.id,
  notificaciones_sin_leer: 2, notificaciones_mias: notifs, propuestas_mias: yo.id !== id(2, 20) ? [] : [{ id: id(15, 1), tipo: 'reserva', perro: 'Nala', servicio: 'Baño y cepillado', fecha: dia(4), hora: '11:00' }],
  propuestas_negocio: [{ id: id(15, 1), tipo: 'reserva', perro: 'Nala', servicio: 'Baño y cepillado', fecha: dia(4), estado: 'pendiente', created_at: hace(5) }],
  negocio_identidad_publica: T.negocio_identidad.filter((n) => n.negocio_id === negocio),
  perro_duenos_nombres: tablas.perro_duenos?.filter((d) => d.rol === 'principal' && d.perros.negocio_id === negocio).map((d) => ({ perro_id: d.perro_id, nombre: d.profiles.nombre, dueno_id: d.dueno_id, perro: d.perros.nombre })),
  recogida_mis_paseos: perros.filter((p, i) => i % 4 !== 3).map((p) => punto(p.id)), recogida_de: (b) => [punto(b.p_perro)],
})

// ---- The few operators the app uses; a filter this does not know is an error, not a silent "everything". ----
const valor = (fila, campo) => campo.replaceAll('->>', '.').split('.').reduce((o, k) => o?.[k], fila)
const prueba = { eq: (a, b) => String(a) === b, neq: (a, b) => String(a) !== b, gt: (a, b) => a > b, gte: (a, b) => a >= b, lt: (a, b) => a < b, lte: (a, b) => a <= b, is: (a, b) => String(a ?? null) === b, in: (a, b) => b.slice(1, -1).split(',').includes(String(a)) }
function filtrar(filas, params) {
  for (const [campo, v] of params) {
    if (['select', 'order', 'offset', 'limit', 'or'].includes(campo)) continue // `or` = plans still open: ours all are
    const [, no, op, dato] = v.match(/^(not\.)?(\w+)\.(.*)$/s)
    if (!prueba[op]) throw new Error(`_portales: ${campo}=${v}`)
    const pasa = (f, c) => prueba[op](valor(f, c), dato) !== !!no, [rel, col] = campo.split('.')
    // A condition on a list inside each row (grupo_membresias.activo) picks in that list, not among the rows.
    filas = filas.some((f) => Array.isArray(f[rel])) ? filas.map((f) => ({ ...f, [rel]: f[rel].filter((x) => pasa(x, col)) })) : filas.filter((f) => pasa(f, campo))
  }
  const orden = (params.get('order') || '').split(',').filter(Boolean).map((o) => o.split('.'))
  filas = [...filas].sort((a, b) => { for (const [c, d] of orden) { const x = valor(a, c), y = valor(b, c); if (x !== y) return (x < y ? -1 : 1) * (d === 'desc' ? -1 : 1) } return 0 })
  const desde = +(params.get('offset') || 0)
  return Object.assign(filas.slice(desde, desde + +(params.get('limit') || 1000)), { total: filas.length })
}

// Touches a row of a list, going to its page as a person would (TASK-058).
export async function toca(page, texto) {
  const fila = page.locator('.dd-lista .dd-fila').filter({ hasText: texto }).first()
  await fila.waitFor({ state: 'attached' })
  for (const flecha of await page.locator('.dd-lista > .dd-pags button').all()) while (!(await fila.isVisible()) && await flecha.isVisible() && await flecha.isEnabled()) await flecha.click()
  await fila.click()
}

// To the last page of the list, where "Ver más" is.
export async function alFinal(page) { const sigue = page.locator('.dd-lista > .dd-pags button').last(); while (await sigue.isEnabled()) await sigue.click() }

// A page signed in as `quien`, on its home. `cambia(tablas)` may edit the rows for one test, and `page.tablas` is what the
// server answers from then on (`refrescar(page)` reads it again); `responde(rpc, datos, tablas)` may change them and answer. `escrituras` = what the app tried to save, `pedidos` = all it
// asked for, `errores` = what broke. `movimiento: true` leaves the motion of the app.
export async function entrar(ui, tamano, quien, { cambia, responde, app = false, movimiento = false } = {}) {
  const tablas = structuredClone(T)
  cambia?.(tablas)
  const yo = tablas.profiles.find((p) => p.id === id(2, QUIEN[quien])), escrituras = [], errores = [], pedidos = []
  const user = { id: yo.id, aud: 'authenticated', role: 'authenticated', email: `${quien}@example.com`, app_metadata: {}, user_metadata: { nombre: yo.nombre }, created_at: '2026-01-01T00:00:00Z' }
  const context = await ui.navegador.newContext({ viewport: TAMANOS[tamano] ?? tamano, reducedMotion: movimiento ? 'no-preference' : 'reduce', serviceWorkers: 'block', bypassCSP: true, timezoneId: 'America/Bogota', locale: 'es-CO' })
  await context.clock.setFixedTime(new Date(AHORA))
  await context.addInitScript(([cfg, app]) => { window.__DD_CFG = cfg; if (app) window.Capacitor = {} }, [{ url: BASE, key: 'nada', fotos: FOTOS }, app])
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
  await context.route((u) => u.origin !== ui.url, async (r) => {
    const q = r.request(), u = new URL(q.url()), da = (json, status = 200) => r.fulfill({ status, headers: cors, json })
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors })
    pedidos.push(`${q.method()} ${u.pathname}${u.search}`)
    if (u.origin === FOTOS) return r.fulfill({ status: q.method() === 'PUT' ? 201 : 200, headers: cors, contentType: 'image/jpeg', body: readFileSync(join(ROOT, 'public', ['login-hero.jpg', 'land-hero.jpg'][(parseInt(u.pathname.slice(-1), 16) || 0) % 2])) })
    if (u.origin !== BASE) return r.abort()
    if (u.pathname.startsWith('/auth/v1/token')) return da({ access_token: `a.${Buffer.from(JSON.stringify({ sub: yo.id, exp: 4e9, role: 'authenticated' })).toString('base64url')}.c`, token_type: 'bearer', expires_in: 3e6, expires_at: 4e9, refresh_token: 'r', user })
    if (u.pathname.startsWith('/auth/v1/')) return da(user)
    const nombre = u.pathname.replace(/^\/rest\/v1\/(rpc\/)?/, '')
    if (u.pathname.includes('/rpc/')) {
      const respuestas = { ...rpc(yo, yo.negocio_id, tablas), ...tablas.rpc }
      if (!(nombre in respuestas)) { escrituras.push({ rpc: nombre, datos: q.postDataJSON() }); return da(responde?.(nombre, q.postDataJSON(), tablas) ?? null) }
      return da(typeof respuestas[nombre] === 'function' ? respuestas[nombre](q.postDataJSON()) : respuestas[nombre])
    }
    if (q.method() !== 'GET') { escrituras.push({ tabla: nombre, metodo: q.method(), datos: q.postDataJSON() }); return da([], 201) }
    try {
      // RLS: whose a dog is, the phones and the money are not for everybody.
      const ve = nombre === 'perro_duenos' && quien === 'oficina' ? [] : nombre === 'profiles' && quien === 'oficina' ? tablas.profiles.map((p) => (p.rol === 'cliente' ? { ...p, contactos: null } : p)) : nombre === 'prestaciones' && ['oficina', 'paseador'].includes(quien) && !tablas.rpc?.has_finanzas ? tablas[nombre].map((p) => ({ ...p, cobros: null })) : tablas[nombre]
      // perfil_fotos: the person's own and, for the owner, those of its people; !inner leaves out who has none (TASK-059).
      const conFoto = /perfil_fotos!inner/.test(u.searchParams.get('select')) ? ve.filter((p) => p.perfil_fotos && (p.id === yo.id || tablas.negocios.some((n) => n.id === p.negocio_id && n.owner_id === yo.id))) : ve
      const filas = filtrar(conFoto, u.searchParams)
      if ((q.headers().prefer || '').includes('count=exact')) return r.fulfill({ status: 200, headers: { ...cors, 'content-range': `0-${filas.length}/${filas.total}` }, json: filas })
      return da((q.headers().accept || '').includes('vnd.pgrst.object') ? filas[0] ?? null : filas)
    } catch (e) { errores.push(`${nombre}${u.search}: ${e.message}`); return da({ message: e.message }, 500) }
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => errores.push(e.message))
  await page.goto(`${ui.url}/login`)
  await page.getByPlaceholder('tu@correo.com').fill(user.email)
  await page.getByPlaceholder('••••••••').fill('nada-real')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.locator('.dd-app .dd-sec:not(.skel-col)').first().waitFor({ timeout: 20_000 })
  if (movimiento) await page.addStyleTag({ content: '#boot{display:none!important}' })
  else await ui.quieta(page)
  return Object.assign(page, { escrituras, errores, pedidos, tablas })
}
export async function refrescar(page) { await page.evaluate(() => window.dispatchEvent(new CustomEvent('supa:refresh'))); for (let n = -1; n !== page.pedidos.length;) { n = page.pedidos.length; await page.waitForTimeout(400) } }

// What Z-6, Z-7, Z-10 and Z-11 forbid, on what is on screen now ([] = nothing wrong). Run it at each size and with each layer open.
export const defectos = (page) => page.evaluate(() => {
  const mal = new Set(), rem = 16 /* a finger does not grow with the letters */, ancho = innerWidth
  const capas = [...document.querySelectorAll('.dd-cal-scrim, .pm-overlay')], tapa = [...document.querySelectorAll('.dd-detalle.abierta')].find((d) => getComputedStyle(d).position === 'fixed')
  const raiz = capas.at(-1) ?? tapa ?? document.querySelector('.dd-app')
  const visto = (e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true })
  const quien = (e) => `${e.tagName.toLowerCase()}.${[...e.classList].filter((c) => !c.startsWith('mu-')).join('.')} "${(e.getAttribute('aria-label') || e.textContent).trim().slice(0, 30)}"`
  // The name of a yes or no may be touched over its whole row (its ::after covers it).
  const rotulo = (l) => l ? (getComputedStyle(l, '::after').position === 'absolute' ? l.offsetParent : l).getBoundingClientRect().height : 0
  if (document.documentElement.scrollWidth > ancho + 1) mal.add(`the page scrolls sideways: ${document.documentElement.scrollWidth} > ${ancho}`)
  const color = (c) => { const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]; if (c.startsWith('color(srgb')) m.splice(0, 3, ...m.slice(0, 3).map((x) => x * 255)); return [m[0], m[1], m[2], m[3] ?? 1] }
  const mezcla = (a, b) => a.slice(0, 3).map((x, i) => x * a[3] + b[i] * (1 - a[3])).concat(1)
  const luz = (c) => { const [r, g, b] = c.map((x) => (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const fondo = (e) => { const pila = []; for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none') return null; const c = color(s.backgroundColor); if (c[3]) pila.push(c); if (c[3] === 1) break } return pila.reduceRight((b, c) => mezcla(c, b), [255, 255, 255, 1]) }
  for (const e of raiz.querySelectorAll('*')) {
    if (!visto(e)) continue
    const s = getComputedStyle(e), caja = e.getBoundingClientRect()
    if (/auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1 && !e.closest('.maplibregl-map')) mal.add(`scrolls sideways: ${quien(e)}`)
    if (e.matches('button, a[href], select, input, textarea, [role=button]') && !e.closest('.maplibregl-map') && caja.width) {
      if (!(e.getAttribute('aria-label') || e.textContent.trim() || e.labels?.length || e.placeholder)) mal.add(`without a name: ${quien(e)}`)
      if (caja.left < -1 || caja.right > ancho + 1) mal.add(`outside the screen: ${quien(e)}`)
      // A box to mark is touched on its label, or on the whole row in the forms Muten draws; the rest, on itself.
      const marca = e.matches('input[type=checkbox], input[type=radio]'), toca = marca ? e.closest('.dd-cal-sheet form .mu-field-group') ?? e.labels?.[0] ?? e : e
      const chico = Math.min(marca ? 99 : caja.width, Math.max(toca.getBoundingClientRect().height, marca ? rotulo(e.labels?.[0]) : 0))
      if (chico < 2.5 * rem - 1 && s.display !== 'inline') mal.add(`small for a finger (${(chico / rem).toFixed(1)}rem): ${quien(e)}`)
    }
    const texto = [...e.childNodes].filter((n) => n.nodeType === 3 && n.data.trim())
    if (!texto.length || !caja.width || e.closest('[disabled], [aria-hidden=true], option')) continue
    if (s.hyphens !== 'auto' && document.documentElement.lang !== 'ja') for (const n of texto) for (const m of n.data.matchAll(/(?<!\S)[¿¡«(]?\p{L}{2,12}[,.:;?!»)]?(?!\S)/gu)) { // a longer one, or an address, may be cut
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length)
      if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) { mal.add(`word cut in two: ${quien(e)}`); break }
    }
    const f = fondo(e)
    if (f) {
      const t = mezcla(color(s.color), f), [a, b] = [luz(t), luz(f)].sort((x, y) => y - x), r = (a + 0.05) / (b + 0.05), px = parseFloat(s.fontSize)
      if (r < (px >= 24 || (px >= 18.66 && +s.fontWeight >= 700) ? 3 : 4.5) - 0.02) mal.add(`contrast ${r.toFixed(1)}: ${quien(e)}`)
    }
    const rango = document.createRange(); rango.selectNodeContents(e)
    const letra = rango.getBoundingClientRect()
    let n = e; while (n !== raiz && getComputedStyle(n).overflowX === 'visible' && !n.matches('button, .dd-fila, .dd-lista, .dd-detalle, .dd-lema, .dd-cat-item')) n = n.parentElement
    if (getComputedStyle(n).overflowX === 'visible' && letra.right > n.getBoundingClientRect().right + 1) mal.add(`text out of its box: ${quien(e)}`)
  }
  // The names under the pictures of the phone's menu (its ::after): the longest word of each fits, in two lines at most.
  const lapiz = document.createElement('canvas').getContext('2d')
  for (const b of raiz.querySelectorAll('.dd-tabbar button')) {
    const s = getComputedStyle(b, '::after')
    if (s.content === 'none' || !visto(b)) continue
    lapiz.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`
    const palabras = b.getAttribute('aria-label').split(' ').map((p) => lapiz.measureText(p).width)
    if (Math.max(...palabras) > b.clientWidth + 0.5 || palabras.length > 2 && lapiz.measureText(b.getAttribute('aria-label')).width > b.clientWidth * 1.8) mal.add(`name of the menu cut: ${quien(b)}`)
  }
  return [...mal]
})
export const ANCHOS = [[320, 600], [390, 844], [640, 400], [768, 1024], [1024, 600], [1280, 800], [1920, 1080]] // 640 = 1280 with the letter at 200 %

// The sections of a portal, by the label its menu shows.
export const SECCIONES = {
  empresa: ['Inicio', 'Paseadores', 'Clientes', 'Salidas', 'Agenda', 'Servicios', 'Perros', 'Reseñas', 'Incidentes', 'Reportes', 'Perfil'],
  oficina: ['Inicio', 'Paseadores', 'Clientes', 'Salidas', 'Agenda', 'Perros', 'Incidentes', 'Perfil'],
  paseador: ['Inicio', 'Agenda', 'Grupos', 'Perros', 'Perfil', 'Perfil/Servicios', 'Perfil/Mis grupos', 'Perfil/Mi horario'],
  independiente: ['Inicio', 'Agenda', 'Grupos', 'Perros', 'Perfil', 'Perfil/Servicios', 'Perfil/Mis grupos', 'Perfil/Mi horario', 'Perfil/Clientes', 'Perfil/Datos legales', 'Perfil/Página de tu negocio', 'Perfil/Políticas', 'Perfil/Incidentes', 'Perfil/Planes', 'Perfil/Reportes', 'Perfil/Reseñas'],
  cliente: ['Inicio', 'Mis perros', 'Reservar', 'Tienda', 'Agenda', 'Perfil'],
}
export const lista = (page) => page.locator('.dd-app .dd-sec:not(.skel-col)').first().waitFor({ timeout: 20_000 })
// The app in another language, as if the person had chosen it. Its texts come with the first page and `muten dev` loads it again (TASK-054).
export async function hablar(ui, page, idioma) {
  await page.evaluate((id) => window.__ddLocal.setItem('dd_idioma', id), idioma)
  await page.reload()
  await page.waitForFunction((id) => document.documentElement.lang === id && !!document.querySelector('.dd-app .dd-sec:not(.skel-col)'), idioma, { timeout: 20_000 })
  await ui.quieta(page)
}
// By the menu of the computer, which is in the page (hidden) on the phone too; 'Perfil/X' = the option X of Perfil.
export async function ir(page, seccion) {
  const [s, opcion] = seccion.split('/')
  await page.locator('.dd-side .dd-lnk').filter({ hasText: s }).first().evaluate((b) => b.click())
  if (opcion) await page.locator('.dd-pf-opt').filter({ hasText: opcion }).first().evaluate((b) => b.click())
  await page.waitForTimeout(150)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [carpeta, solo] = process.argv.slice(2)
  mkdirSync(carpeta, { recursive: true })
  const ui = await abrir()
  try {
    await Promise.all(Object.keys(TAMANOS).flatMap((t) => Object.keys(QUIEN).filter((q) => !solo || q === solo).map(async (q) => {
      const page = await entrar(ui, t, q)
      for (const s of SECCIONES[q]) { await ir(page, s); await page.waitForTimeout(500); await page.screenshot({ path: join(carpeta, `${q}-${t}-${s.replace(/[ /]/g, '-').toLowerCase()}.png`), fullPage: false }) }
      console.log(q, t, page.errores.length ? page.errores : 'bien')
      await page.context().close()
    })))
  } finally { await ui.cerrar() }
}
