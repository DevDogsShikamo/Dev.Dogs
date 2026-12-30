// A business full of life for looking at the app on STAGING (never production: loadConfig refuses it). It adds, over
// seed_demo.mjs, to "Patitas del Norte" and "Camilo Paseos": more people, dogs, outings, services, products, a month of
// history with its charges, plans, reviews, incidents, proposals and notices. Every person and place is invented.
// Run it again any day: it repeats nothing, and what has already passed by then is left as done.
//
//   DEMO_PASSWORD='…' node supabase/seed_demo_lleno.mjs     (only for the accounts it creates; the others keep theirs)
import { createClient } from '@supabase/supabase-js'
import { loadConfig } from '../tests/security/_env.mjs'
import { aprobar } from '../tests/security/_actors.mjs'
import { sql } from '../tests/security/_sql.mjs'
import { AVISO_ROL_VERSION, POLITICA_VERSION } from '../src/lib/politica.js'

const PASSWORD = process.env.DEMO_PASSWORD
if (!PASSWORD || PASSWORD.length < 8) throw new Error('set DEMO_PASSWORD (8+ chars) to the password of the new demo accounts')
const cfg = loadConfig()
const db = createClient(cfg.url, cfg.serviceKey, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { transport: class {} } })
const ok = ({ error, data }, what) => {
  if (error) throw new Error(`${what}: ${error.message}`)
  return data
}
const uuid = (kind, n) => `dede00${kind}-0000-4000-8000-${String(n).padStart(12, '0')}` // from 101 on: seed_demo.mjs has the first ones
const dia = (n) => new Date(Date.now() - 5 * 36e5 + n * 864e5).toISOString().slice(0, 10) // Bogotá day
const NORTE = uuid('02', 1), FREE = uuid('02', 4), LAURA = uuid('01', 1), SANTIAGO = uuid('01', 4), VALENTINA = uuid('01', 5), CAMILO = uuid('01', 9)
const DESDE = '2026-12-01', HASTA = '2027-03-31', CIERRE = '2027-01-01' // the holiday of the business: nothing can be booked that day

// ---- People ----
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, '.')
const gente = [
  ['oficina', 'Daniela Ortiz', NORTE], ['paseador', 'Julián Peña', NORTE], ['paseador', 'Andrea Lozano', NORTE],
  ...['Marta Rincón', 'Ricardo Villamizar', 'Isabel Cano', 'Nicolás Prieto', 'Paula Zamora', 'Andrés Beltrán', 'Laura Pineda', 'Óscar Tovar', 'Catalina Mejía', 'Felipe Arango'].map((n) => ['cliente', n, NORTE]),
  ...['Sofía León', 'Tomás Gil', 'Elena Castro'].map((n) => ['cliente', n, FREE]),
].map(([tag, nombre, neg], i) => ({ id: uuid('01', 101 + i), tag, rol: tag === 'oficina' ? 'empresa' : tag, nombre, neg, email: `demo.${tag}.${slug(nombre)}@example.com`, telefono: `+57 300 000 00${10 + i}` }))
const [DANIELA, JULIAN, ANDREA] = gente.map((p) => p.id)
const cliente = (n) => gente.filter((p) => p.tag === 'cliente')[n].id
const ANA = uuid('01', 10)

// ---- Dogs: name, breed, size, behaviour, how they get on, owner, last certificate (days ago), note, more ----
const perros = [
  ['Nina', 'Criollo', 'mediano', 'tranquilo', 'excelente', ANA, 60, 'Le teme a las motos: cruzar por la cebra.'],
  ['Bimba', 'Golden retriever', 'grande', 'energico', 'excelente', cliente(0), 40, 'Pasa primero el portón y luego se le pone la correa.'],
  ['Duque', 'Bulldog inglés', 'mediano', 'tranquilo', 'bueno', cliente(1), 200, 'No corre con calor. Llevar agua.'],
  ['Frida', 'Border collie', 'mediano', 'energico', 'bueno', cliente(1), 200, ''],
  ['Simba', 'Husky siberiano', 'grande', 'energico', 'bueno', cliente(2), 90, 'Arnés azul, no collar.'],
  ['Pepa', 'Schnauzer', 'pequeno', 'reactivo', 'cuidado', cliente(3), 30, 'Ladra a las bicicletas.'],
  ['Trufa', 'Cocker spaniel', 'mediano', 'tranquilo', 'excelente', cliente(4), 10, ''],
  ['Balto', 'Pastor alemán', 'grande', 'reactivo', 'selectivo', cliente(5), 120, 'Solo con correa corta.'],
  ['Mostaza', 'Dachshund', 'pequeno', 'energico', 'bueno', cliente(6), 400, ''],
  ['Kiwi', 'Yorkshire', 'pequeno', 'tranquilo', 'bueno', cliente(6), null, 'Dejar en portería con Don Luis.'],
  ['Lupe', 'Labrador', 'grande', 'tranquilo', 'excelente', cliente(7), 75, ''],
  ['Greta', 'Samoyedo', 'grande', 'tranquilo', 'excelente', cliente(8), 20, 'Secar las patas si llueve.', { en_celo: true }],
  ['Rufo', 'Beagle', 'mediano', 'energico', 'bueno', cliente(9), 150, 'Come lo que encuentra en el piso.'],
  ['Olivia', 'Poodle', 'pequeno', 'tranquilo', 'excelente', cliente(9), 150, ''],
  ['Mora', 'Criollo', 'mediano', 'tranquilo', 'excelente', cliente(10), 45, 'Timbre dañado: escribir al llegar.', { neg: FREE }],
  ['Tango', 'Boxer', 'grande', 'energico', 'bueno', cliente(11), 90, '', { neg: FREE }],
  ['Uva', 'Pug', 'pequeno', 'tranquilo', 'bueno', cliente(12), 15, 'Paseo corto si hace sol.', { neg: FREE }],
].map(([nombre, raza, tamano, conducta, sociabilidad, dueno, certificado, tips, { neg = NORTE, ...mas } = {}], i) => ({ dueno, fila: { id: uuid('03', 101 + i), negocio_id: neg, nombre, raza, tamano, conducta, sociabilidad, compatible: conducta !== 'reactivo', tips: tips || null, certificado_salud: certificado === null ? null : dia(-certificado), activo: true, en_celo: false, ...mas } }))
const perro = (nombre) => perros.find((p) => p.fila.nombre === nombre).fila.id
const LOS_DE_ANTES = { Rocky: uuid('03', 1), Luna: uuid('03', 2), Max: uuid('03', 3), Kira: uuid('03', 4), Toby: uuid('03', 5), Nala: uuid('03', 6) }

// ---- What is sold: name, kind, minutes, price, price of the month ----
const servicios = [
  [NORTE, 'Paseo individual', 'paseo', 60, 35000], [NORTE, 'Baño y cepillado', 'bano', 90, 48000], [NORTE, 'Guardería de día', 'guarderia', 480, 62000], [NORTE, 'Corte de pelo', 'corte', 60, 55000],
  [NORTE, 'Plan mensual de paseos', 'paseo', 60, 0, 320000], [NORTE, 'Concentrado adulto 3 kg', 'comida', 0, 74000], [NORTE, 'Arnés acolchado', 'accesorio', 0, 58000], [NORTE, 'Galletas de avena', 'comida', 0, 16000],
  [FREE, 'Baño en casa', 'bano', 60, 40000], [FREE, 'Plan mensual', 'paseo', 60, 0, 280000],
].map(([neg, nombre, tipo, duracion_min, precio, mensual = 0], i) => ({ fila: { id: uuid('05', 101 + i), negocio_id: neg, nombre, tipo, duracion_min, modelo_cobro: mensual ? 'mensual' : 'por_uso', activo: true }, tarifa: { servicio_id: uuid('05', 101 + i), negocio_id: neg, precio, precio_mensual: mensual } }))
const servicio = (nombre) => servicios.find((s) => s.fila.nombre === nombre).fila

// ---- Outings: name, area, hour, colour, walker, days, dogs. The first two exist already and only get more dogs. ----
const LV = ['lun', 'mar', 'mie', 'jue', 'vie']
const salidas = [
  [uuid('04', 1), NORTE, , , , , , LV, ['Bimba', 'Nina', 'Trufa']], [uuid('04', 2), NORTE, , , , , , LV, ['Frida', 'Duque']],
  [uuid('04', 101), NORTE, 'Salida Santa Bárbara', 'Santa Bárbara', '07:00', 'teal', ANDREA, LV, ['Simba', 'Lupe', 'Rufo', 'Greta']],
  [uuid('04', 102), NORTE, 'Salida Chapinero', 'Chapinero', '09:00', 'green', JULIAN, LV, ['Mostaza', 'Kiwi', 'Pepa', 'Olivia', 'Max']],
  [uuid('04', 103), NORTE, 'Tarde Cedritos', 'Cedritos', '15:00', 'yellow', SANTIAGO, LV, ['Rocky', 'Duque', 'Balto', 'Trufa']],
  [uuid('04', 104), NORTE, 'Tarde Rosales', 'Rosales', '16:30', 'purple', VALENTINA, ['mar', 'jue', 'vie'], ['Kira', 'Nina', 'Toby']],
  [uuid('04', 105), NORTE, 'Tarde Colina', 'Colina Campestre', '17:00', 'orange', ANDREA, ['lun', 'mie', 'vie', 'sab'], ['Simba', 'Lupe', 'Bimba']],
  [uuid('04', 106), NORTE, 'Salida Virrey', 'El Virrey', '11:00', 'blue', null, ['mie', 'vie', 'sab'], ['Olivia', 'Rufo', 'Nala']],
  [uuid('04', 107), FREE, 'Tarde Palermo', 'Palermo', '16:00', 'blue', CAMILO, ['lun', 'mie', 'vie'], ['Mora', 'Tango', 'Uva']],
  [uuid('04', 108), FREE, 'Sábado Galerías', 'Galerías', '10:00', 'green', CAMILO, ['sab'], ['Mora', 'Uva']],
]
const membresias = salidas.flatMap(([grupo, , , , , , , dias, nombres]) => nombres.map((n) => [grupo, LOS_DE_ANTES[n] ?? perro(n), dias]))
  .map(([grupo_id, perro_id, dias], i) => ({ id: uuid('07', 101 + i), grupo_id, perro_id, activo: true, recurrencia: { tipo: 'semanal', dias }, fecha_desde: DESDE, fecha_hasta: HASTA }))

// ---- Apart from the outings: baths, daycare, haircuts and purchases. Days from the first time this runs. ----
const sueltas = [
  ['Nina', 'Baño y cepillado', 2, '10:00', JULIAN], ['Bimba', 'Guardería de día', 1, '08:00', null], ['Trufa', 'Corte de pelo', 3, '14:00', ANDREA], ['Kiwi', 'Baño y cepillado', 1, '11:30', null],
  ['Balto', 'Paseo individual', 1, '18:00', JULIAN], ['Lupe', 'Baño y cepillado', 7, '09:30', ANDREA], ['Simba', 'Guardería de día', 8, '08:00', null], ['Duque', 'Paseo individual', 6, '07:30', SANTIAGO],
  ['Nina', 'Baño y cepillado', -20, '10:00', JULIAN], ['Olivia', 'Corte de pelo', -12, '15:00', ANDREA], ['Bimba', 'Guardería de día', -8, '08:00', JULIAN], ['Frida', 'Paseo individual', -5, '18:00', JULIAN],
  ['Nina', 'Galletas de avena', -6, '', null, 2], ['Bimba', 'Concentrado adulto 3 kg', -3, '', null, 1], ['Pepa', 'Arnés acolchado', -1, '', null, 1], ['Mora', 'Baño en casa', 4, '09:00', CAMILO],
].map(([p, s, n, hora, cuidador_id, cantidad], i) => { const sv = servicio(s); return { id: uuid('06', 101 + i), negocio_id: sv.negocio_id, perro_id: perro(p), servicio_id: sv.id, tipo: sv.tipo, cuidador_id, fecha: dia(n), estado: cantidad ? 'finalizado' : 'programado', detalle: cantidad ? { cantidad } : { hora, duracion: sv.duracion_min } } })

const resenas = [ // author, stars, text, state
  [NORTE, cliente(0), 5, 'Bimba llega feliz y cansada. Siempre avisan a la hora.', 'aprobada'], [NORTE, cliente(1), 4, 'Muy cumplidos con los horarios y con el calor de Duque.', 'aprobada'],
  [NORTE, cliente(4), 5, 'Nos mandan fotos en cada salida, da mucha tranquilidad.', 'aprobada'], [NORTE, cliente(9), 5, 'Santiago y su equipo tienen toda la paciencia del mundo.', 'pendiente'],
  [NORTE, cliente(3), 3, 'Buen servicio, aunque un par de veces llegaron diez minutos tarde.', 'pendiente'], [FREE, cliente(10), 5, 'Camilo conoce a Mora como si fuera suya.', 'aprobada'], [FREE, cliente(11), 5, 'Tango vuelve tranquilo a casa. Recomendado.', 'pendiente'],
].map(([negocio_id, autor_id, rating, texto, estado], i) => ({ negocio_id, autor_id, rating, texto, estado, publicar_nombre: i % 2 === 0, ...(estado === 'aprobada' && { moderated_at: `${dia(-3)}T15:00:00Z`, moderated_by: negocio_id === FREE ? CAMILO : LAURA }) }))
const incidentes = [
  [NORTE, 'Lupe', 'lesion', 'Se cortó una almohadilla con un vidrio en el parque. Se limpió, se vendó y se avisó a su familia.', -9, ANDREA], [NORTE, 'Pepa', 'pelea', 'Gruñó a otro perro en la esquina de la 60. Se separaron a tiempo; sin heridas.', -4, JULIAN],
  [FREE, 'Tango', 'salud', 'Vomitó al final del paseo. Descansó y tomó agua; se avisó a su familia.', -6, CAMILO],
].map(([negocio_id, p, tipo, descripcion, n, reportado_por], i) => ({ id: uuid('08', 101 + i), negocio_id, perro_id: perro(p), tipo, descripcion, reportado_por, created_at: `${dia(n)}T16:20:00Z` }))
const PAREJAS = [['Pepa', 'Mostaza', 'cuidado', 'reactividad', 'Se gruñen por la pelota.'], ['Balto', 'Rocky', 'no_tolera', 'agresion', 'Nunca juntos en el ascensor.'], ['Trufa', 'Bimba', 'tolera', '', 'Juegan bien si hay espacio.']]

async function personas() {
  for (const p of gente) {
    const { error } = await db.auth.admin.createUser({ id: p.id, email: p.email, password: PASSWORD, email_confirm: true, user_metadata: { nombre: p.nombre } })
    if (error && !/already|exists|registered/i.test(error.message)) throw new Error(`create ${p.email}: ${error.message}`)
  }
  ok(await db.from('profiles').upsert(gente.map((p) => ({ id: p.id, negocio_id: p.neg, rol: p.rol, nombre: p.nombre, verificado: p.tag === 'paseador' }))), 'profiles')
  ok(await db.from('contactos').upsert(gente.map((p) => ({ user_id: p.id, negocio_id: p.neg, rol: p.rol, telefono: p.telefono })), { onConflict: 'user_id' }), 'contactos')
  ok(await db.from('consentimientos').upsert(gente.map((p) => ({ user_id: p.id, policy_version: POLITICA_VERSION })), { onConflict: 'user_id,policy_version', ignoreDuplicates: true }), 'consentimientos')
  ok(await db.from('aceptaciones').upsert(gente.filter((p) => p.rol === 'cliente').map((p) => ({ user_id: p.id, tipo: 'aviso_rol', negocio_id: p.neg, version: AVISO_ROL_VERSION })), { onConflict: 'user_id,tipo,negocio_id,version', ignoreDuplicates: true }), 'aceptaciones')
  ok(await db.from('nomina').upsert([[SANTIAGO, 1500000], [VALENTINA, 1450000], [JULIAN, 1300000]].map(([user_id, salario_fijo]) => ({ user_id, negocio_id: NORTE, salario_fijo })), { ignoreDuplicates: true, onConflict: 'user_id' }), 'nomina')
}

async function catalogo() {
  ok(await db.from('servicios').upsert(servicios.map((s) => s.fila)), 'servicios')
  ok(await db.from('tarifas').upsert(servicios.map((s) => s.tarifa)), 'tarifas')
  ok(await db.from('perros').upsert(perros.map((p) => p.fila), { ignoreDuplicates: true }), 'perros') // what was edited in the app stays
  ok(await db.from('perro_duenos').upsert(perros.map((p) => ({ perro_id: p.fila.id, dueno_id: p.dueno, rol: 'principal', estado: 'activo' })), { onConflict: 'perro_id,dueno_id', ignoreDuplicates: true }), 'perro_duenos')
  const paseo = { [NORTE]: uuid('05', 1), [FREE]: uuid('05', 4) }
  ok(await db.from('grupos').upsert(salidas.filter((s) => s[2]).map(([id, negocio_id, nombre, zona, hora, color, cuidador_id]) => ({ id, negocio_id, nombre, zona, hora, color, cuidador_id, servicio_id: paseo[negocio_id], duracion_min: 60, activo: true })), { ignoreDuplicates: true }), 'grupos')
  ok(await db.from('grupo_membresias').upsert(membresias, { onConflict: 'grupo_id,perro_id', ignoreDuplicates: true }), 'grupo_membresias')
  ok(await db.from('prestaciones').upsert(sueltas.filter((s) => s.negocio_id !== NORTE || s.fecha !== CIERRE), { ignoreDuplicates: true }), 'prestaciones')
  ok(await db.from('resenas').upsert(resenas, { onConflict: 'negocio_id,autor_id', ignoreDuplicates: true }), 'resenas')
  ok(await db.from('incidentes').upsert(incidentes, { ignoreDuplicates: true }), 'incidentes')
  ok(await db.from('propuestas').upsert([
    { id: uuid('09', 101), negocio_id: NORTE, perro_id: perro('Nina'), tipo: 'reserva', servicio_id: servicio('Corte de pelo').id, fecha: dia(9), creado_por: LAURA },
    { id: uuid('09', 102), negocio_id: NORTE, perro_id: perro('Lupe'), tipo: 'reserva', servicio_id: servicio('Guardería de día').id, fecha: dia(10), creado_por: LAURA },
  ], { ignoreDuplicates: true }), 'propuestas')
  // Pickup points on streets and parks of each area, not on anybody's door.
  const punto = (id, negocio_id, i, nota) => ({ perro_id: id, negocio_id, lat: 4.665 + (i % 6) * 0.0085, lng: -74.055 + (i % 5) * 0.0055, nota })
  ok(await db.from('perro_recogida').upsert([...Object.values(LOS_DE_ANTES).map((id, i) => punto(id, NORTE, i + 3, 'Portería')), ...perros.filter((p, i) => i % 5 !== 4).map((p, i) => punto(p.fila.id, p.fila.negocio_id, i, i % 2 ? 'Portería, torre 2' : ''))], { ignoreDuplicates: true }), 'perro_recogida')
}

// What has a rule of its own goes with the function the app calls, as the person who may call it; the walks, in one go.
const vida = () => sql(`do $$
declare
  v_ahora timestamp := now() at time zone 'America/Bogota';
  r record;
begin
  perform set_config('dd.precio_catalogo', 'on', true);
  update public.negocios set zonas = '["Usaquén","Chicó","Chapinero","Cedritos","Santa Bárbara","Rosales","Colina Campestre","El Virrey"]' where id = '${NORTE}' and zonas = '[]';
  update public.negocios set zonas = '["Teusaquillo","Palermo","Galerías"]' where id = '${FREE}' and zonas = '[]';
  update public.grupo_membresias m set fecha_hasta = '${HASTA}' from public.grupos g
   where g.id = m.grupo_id and g.negocio_id::text like 'dede0002-%' and m.fecha_hasta < '${HASTA}' and m.activo;
  ${PAREJAS.map(([a, b, nivel, motivo, nota]) => [[a, b], [b, a]].map(([x, y]) => { const [i, j] = [x, y].map((n) => LOS_DE_ANTES[n] ?? perro(n)); return `update public.perros set incompatibles = incompatibles || '${JSON.stringify([{ id: j, nivel, motivo, nota }])}'::jsonb where id = '${i}' and not incompatibles @> '[{"id":"${j}"}]';` }).join('\n  ')).join('\n  ')}

  -- The month behind, and the eight weeks ahead with the agenda's own function.
  insert into public.prestaciones (negocio_id, perro_id, servicio_id, grupo_id, tipo, cuidador_id, fecha, estado, detalle)
  select g.negocio_id, m.perro_id, g.servicio_id, g.id, 'paseo', g.cuidador_id, d::date, 'finalizado', jsonb_build_object('hora', g.hora, 'duracion', g.duracion_min, 'direccion', coalesce(g.zona, ''))
    from public.grupo_membresias m join public.grupos g on g.id = m.grupo_id
    cross join generate_series(date '${DESDE}', v_ahora::date - 1, interval '1 day') d
   where g.negocio_id in ('${NORTE}', '${FREE}') and m.id::text like 'dede0007-%' and m.activo and d::date >= m.fecha_desde and public.recurrencia_aplica(m.recurrencia, d::date)
     and not exists (select 1 from public.prestaciones x where x.perro_id = m.perro_id and x.grupo_id = g.id and x.fecha = d::date);
  for r in select m.id from public.grupo_membresias m join public.grupos g on g.id = m.grupo_id where g.negocio_id::text like 'dede0002-%' and m.activo loop
    perform public.agenda_materializar(r.id);
  end loop;

  -- What has already passed happened: most went out, a few did not.
  update public.prestaciones p set
         estado = case when h < 5 then 'no_asistio' when h < 8 then 'cancelado' else 'finalizado' end,
         detalle = p.detalle || case when h < 5 then jsonb_build_object('motivo_no_salio', (array['enfermo', 'ausente', 'cancelo'])[1 + h % 3]) when h < 8 then '{}'::jsonb
           else jsonb_build_object('hora_recibido', to_char(t.ini + (h % 9) * interval '1 minute', 'HH24:MI'), 'hora_entrega', to_char(t.fin + (h % 13) * interval '1 minute', 'HH24:MI')) end
    from (select id, abs(hashtext(id::text)) % 100 h, fecha + (detalle->>'hora')::time ini, fecha + (detalle->>'hora')::time + coalesce((detalle->>'duracion')::int, 60) * interval '1 minute' fin
            from public.prestaciones where negocio_id in ('${NORTE}', '${FREE}') and detalle->>'hora' ~ '^[0-2][0-9]:[0-5][0-9]$') t
   where t.id = p.id and p.fecha <= v_ahora::date and t.fin <= v_ahora and (p.estado in ('programado', 'en_curso') or (p.estado = 'finalizado' and p.tipo = 'paseo' and not p.detalle ? 'hora_recibido'));
  -- What is out right now.
  update public.prestaciones p set estado = 'en_curso', detalle = p.detalle || jsonb_build_object('hora_recibido', p.detalle->>'hora')
    from public.perros d
   where d.id = p.perro_id and not d.en_celo and not d.enfermedad_contagiosa and p.negocio_id in ('${NORTE}', '${FREE}') and p.estado = 'programado' and p.fecha = v_ahora::date and p.cuidador_id is not null
     and p.detalle->>'hora' ~ '^[0-2][0-9]:[0-5][0-9]$' and p.fecha + (p.detalle->>'hora')::time <= v_ahora;

  -- Charges: more than a week old, nearly all paid.
  update public.cobros c set cobrable = false from public.prestaciones p where p.id = c.prestacion_id and p.negocio_id in ('${NORTE}', '${FREE}') and p.estado in ('cancelado', 'no_asistio') and c.cobrable;
  update public.cobros c set cobrado = true, confirmado_por = n.owner_id, confirmado_at = (p.fecha + 2)::timestamptz
    from public.prestaciones p join public.negocios n on n.id = p.negocio_id
   where p.id = c.prestacion_id and p.negocio_id in ('${NORTE}', '${FREE}') and p.estado = 'finalizado' and p.fecha < v_ahora::date - 7 and c.cobrable and not c.cobrado and abs(hashtext(c.prestacion_id::text)) % 10 <> 0;

  -- Notices of the business, once.
  insert into public.notificaciones (id, negocio_id, tipo, ref_id, resumen, para, created_at) values
    ('${uuid('10', 1)}', '${NORTE}', 'reserva', '${uuid('06', 101)}', 'Nina · Baño y cepillado', 'office', now() - interval '40 minutes'),
    ('${uuid('10', 2)}', '${NORTE}', 'compra', '${uuid('06', 115)}', 'Pepa · Arnés acolchado', 'office', now() - interval '3 hours'),
    ('${uuid('10', 3)}', '${NORTE}', 'perro_nuevo', '${perro('Greta')}', 'Greta · Samoyedo', 'owner', now() - interval '1 day')
  on conflict (id) do nothing;

  -- As Laura and as Camilo: the monthly plans, the holiday and the invitations.
  for r in select * from (values ('${LAURA}', '${perro('Lupe')}'::uuid, '${servicio('Plan mensual de paseos').id}'::uuid, 'Año Nuevo', 'paseador.nuevo@example.com', 'paseador'),
                                 ('${LAURA}', '${perro('Simba')}', '${servicio('Plan mensual de paseos').id}', null, 'cliente.nueva@example.com', 'cliente'),
                                 ('${CAMILO}', '${perro('Tango')}', '${servicio('Plan mensual').id}', null, 'vecina.palermo@example.com', 'cliente')) v(quien, perro, plan, cierre, correo, rol) loop
    perform set_config('request.jwt.claims', json_build_object('sub', r.quien, 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', r.quien, true);
    if not exists (select 1 from public.suscripciones where perro_id = r.perro and estado = 'activa') then perform public.plan_mensual_activar(r.perro, r.plan); end if;
    if r.cierre is not null and not exists (select 1 from public.negocios n, jsonb_array_elements(n.cierres) c where n.id = '${NORTE}' and c->>'desde' = '${CIERRE}') and v_ahora::date <= date '${CIERRE}' then
      perform public.negocio_cierre_agregar('${CIERRE}', '${CIERRE}', r.cierre);
    end if;
    if not exists (select 1 from public.invitaciones where email = r.correo and estado = 'pendiente' and expires_at > now()) then
      insert into public.invitaciones (negocio_id, rol, email, invitado_por, codigo_hash)
        select negocio_id, r.rol, r.correo, id, extensions.digest(gen_random_uuid()::text, 'sha256') from public.profiles where id = r.quien::uuid;
    end if;
  end loop;
end $$;`)

await personas()
aprobar(...gente.map((p) => p.id)) // the document check is required to open a portal; an approved one stays as it is
await catalogo()
vida()
ok(await db.from('permisos').upsert({ user_id: DANIELA, negocio_id: NORTE, finanzas: false, otorgado_por: LAURA }, { onConflict: 'user_id', ignoreDuplicates: true }), 'permisos')

for (const [neg, nombre] of [[NORTE, 'Patitas del Norte'], [FREE, 'Camilo Paseos']]) {
  const cuenta = async (tabla, q = (x) => x) => { const { count, error } = await q(db.from(tabla).select('*', { count: 'exact', head: true }).eq('negocio_id', neg)); if (error) throw new Error(`${tabla}: ${error.message}`); return count }
  const estados = {}
  for (const e of ['finalizado', 'en_curso', 'programado', 'no_asistio', 'cancelado']) estados[e] = await cuenta('prestaciones', (x) => x.eq('estado', e))
  console.log(nombre, { personas: await cuenta('profiles'), perros: await cuenta('perros'), salidas: await cuenta('grupos'), servicios: await cuenta('servicios'), planes: await cuenta('suscripciones'), resenas: await cuenta('resenas'), ...estados })
}
console.log(gente.filter((p) => p.tag !== 'cliente').map((p) => `${p.tag.padEnd(9)} ${p.nombre.padEnd(16)} ${p.email}`).join('\n'))
