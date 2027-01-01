// Businesses full of life for looking at the app on STAGING (never production: loadConfig refuses it). It adds, over
// seed_demo.mjs, more people, dogs, outings, services, products, a month of history with its charges, plans, reviews,
// incidents, proposals and notices, and four businesses: one that sells no walks (baths, daycare, haircuts), a second
// independent walker, one just opened, with nothing yet, and a shop that is also a vet. All but the new one publish their page. Every person and place is invented.
// Run it again any day: it repeats nothing, keeps what was edited in the app, and leaves as done what has already passed.
//
//   DEMO_PASSWORD='…' FOTOS_URL='https://…' node supabase/seed_demo_lleno.mjs
//   (the password is only for the accounts it creates, the others keep theirs; FOTOS_URL is the staging photo Worker)
import { createClient } from '@supabase/supabase-js'
import { loadConfig } from '../tests/security/_env.mjs'
import { aprobar } from '../tests/security/_actors.mjs'
import { sql } from '../tests/security/_sql.mjs'
import { AVISO_ROL_VERSION, POLITICA_VERSION, TERMINOS_NEGOCIO_VERSION } from '../src/lib/politica.js'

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
const prox = (dow, desde = 2) => { for (let n = desde; ; n++) if (new Date(dia(n)).getUTCDay() === dow) return dia(n) } // the next Monday (1), Saturday (6)…
const NORTE = uuid('02', 1), SUR = uuid('02', 2), CENTRO = uuid('02', 3), FREE = uuid('02', 4), SPA = uuid('02', 101), MANU = uuid('02', 102), NUEVA = uuid('02', 103), VET = uuid('02', 104)
const LLENAS = [NORTE, SUR, CENTRO, FREE, SPA, MANU, VET], EN = `('${LLENAS.join("', '")}')`
const [LAURA, ANDRES, MARIANA, SANTIAGO, VALENTINA, JULIAN_C, DANIELA_O, FELIPE, CAMILO] = Array.from({ length: 9 }, (_, i) => uuid('01', i + 1))
const DESDE = '2026-12-01', HASTA = '2027-03-31', CIERRES = { [NORTE]: ['2027-01-01', 'Año Nuevo'], [SUR]: ['2027-01-11', 'Día de los Reyes Magos'] } // nothing can be booked those days

// ---- People ----
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, '.')
const gente = [
  ['oficina', 'Daniela Ortiz', NORTE], ['paseador', 'Julián Peña', NORTE], ['paseador', 'Andrea Lozano', NORTE],
  ...['Marta Rincón', 'Ricardo Villamizar', 'Isabel Cano', 'Nicolás Prieto', 'Paula Zamora', 'Andrés Beltrán', 'Laura Pineda', 'Óscar Tovar', 'Catalina Mejía', 'Felipe Arango'].map((n) => ['cliente', n, NORTE]),
  ...['Sofía León', 'Tomás Gil', 'Elena Castro'].map((n) => ['cliente', n, FREE]),
  // The place in this list is the id: new people go at the end.
  ['oficina', 'Mónica Arias', SUR], ['paseador', 'Esteban Cruz', SUR], ['paseador', 'Lorena Vidal', CENTRO],
  ['empresa', 'Beatriz Londoño', SPA], ['paseador', 'Óscar Henao', SPA], ['paseador', 'Carolina Mesa', SPA], ['freelance', 'Manuela Zapata', MANU], ['empresa', 'Ignacio Rendón', NUEVA],
  ...['Verónica Salas', 'Hernán Duarte', 'Luisa Montoya', 'Gustavo Peláez', 'Adriana Cely'].map((n) => ['cliente', n, SUR]),
  ...['Rafael Nieto', 'Pilar Acosta', 'Mauricio Barrera'].map((n) => ['cliente', n, CENTRO]),
  ...['Jimena Toro', 'Rubén Franco', 'Alicia Marín', 'Álvaro Ochoa', 'Tatiana Gaviria'].map((n) => ['cliente', n, SPA]), // Tatiana has no dog yet
  ...['Cristina Vélez', 'Julio Arbeláez', 'Renata Bravo'].map((n) => ['cliente', n, MANU]),
  ['empresa', 'Natalia Uribe', VET], ...['Samuel Restrepo', 'Lucía Hoyos', 'Fernando Cuartas', 'Inés Zuluaga'].map((n) => ['cliente', n, VET]),
].map(([tag, nombre, neg], i) => ({ id: uuid('01', 101 + i), tag, rol: { oficina: 'empresa', freelance: 'paseador' }[tag] ?? tag, nombre, neg, email: `demo.${tag}.${slug(nombre)}@example.com`, telefono: `+57 300 000 00${10 + i}` }))
const quien = (nombre) => gente.find((p) => p.nombre === nombre).id
const [DANIELA, JULIAN, ANDREA] = gente.map((p) => p.id)
const ESTEBAN = quien('Esteban Cruz'), LORENA = quien('Lorena Vidal'), BEATRIZ = quien('Beatriz Londoño'), OSCAR = quien('Óscar Henao'), CAROLINA = quien('Carolina Mesa'), MANUELA = quien('Manuela Zapata')
const DUENO = { [NORTE]: LAURA, [SUR]: ANDRES, [CENTRO]: MARIANA, [FREE]: CAMILO, [SPA]: BEATRIZ, [MANU]: MANUELA, [VET]: quien('Natalia Uribe') }
const negocios = [ // id, owner, name, kind, address, areas
  [SPA, BEATRIZ, 'Guau Spa y Guardería', 'empresa', 'Circular 73 # 39-20, Medellín', ['Laureles', 'Estadio']], [MANU, MANUELA, 'Manuela Paseos', 'independiente', 'Calle 30A # 76-10, Medellín', ['Belén', 'La Mota']],
  [NUEVA, quien('Ignacio Rendón'), 'Huellas Nuevas', 'empresa', 'Carrera 70 # 44-15, Medellín', []],
  [VET, quien('Natalia Uribe'), 'Mundo Mascota', 'empresa', 'Carrera 43A # 7-50, Medellín', ['El Poblado', 'Envigado', 'Manila']],
].map(([id, owner_id, nombre, tipo, direccion, zonas], i) => ({ fila: { id, owner_id, nombre, tipo, zonas, slug: `demo-${slug(nombre).split('.')[0]}` }, legal: { negocio_id: id, razon_social: tipo === 'empresa' ? `${nombre} SAS` : gente.find((p) => p.id === owner_id).nombre, doc_tipo: tipo === 'empresa' ? 'NIT' : 'CC', doc_numero: tipo === 'empresa' ? `90110050${i}-${i + 4}` : '1000000001', direccion, telefono: gente.find((p) => p.id === owner_id).telefono, correo: gente.find((p) => p.id === owner_id).email } }))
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
  ['Apolo', 'Dálmata', 'grande', 'energico', 'bueno', quien('Verónica Salas'), 30, 'Jala al comienzo; a las dos cuadras se calma.', { neg: SUR }],
  ['Chispa', 'Jack Russell', 'pequeno', 'energico', 'excelente', quien('Verónica Salas'), 30, '', { neg: SUR }],
  ['Dante', 'Dóberman', 'grande', 'tranquilo', 'selectivo', quien('Hernán Duarte'), 110, 'Presentarlo despacio a perros nuevos.', { neg: SUR }],
  ['Lila', 'Maltés', 'pequeno', 'tranquilo', 'excelente', quien('Luisa Montoya'), null, 'Falta su certificado de salud.', { neg: SUR }],
  ['Marley', 'Labrador', 'grande', 'tranquilo', 'excelente', quien('Gustavo Peláez'), 60, 'Tos de las perreras: en casa hasta que pase.', { neg: SUR, enfermedad_contagiosa: true }],
  ['Perla', 'Weimaraner', 'grande', 'energico', 'bueno', quien('Adriana Cely'), 380, 'Certificado vencido: pedirlo.', { neg: SUR }],
  ['Tito', 'Pinscher', 'pequeno', 'reactivo', 'cuidado', quien('Adriana Cely'), 25, 'Mejor adelante del grupo.', { neg: SUR }],
  ['Arequipe', 'Criollo', 'mediano', 'tranquilo', 'excelente', quien('Rafael Nieto'), 70, '', { neg: CENTRO }],
  ['Panela', 'Cocker spaniel', 'mediano', 'tranquilo', 'bueno', quien('Pilar Acosta'), 45, 'Recogerla por la puerta de la 5.ª.', { neg: CENTRO }],
  ['Sol', 'Beagle', 'mediano', 'energico', 'bueno', quien('Mauricio Barrera'), 100, '', { neg: CENTRO }],
  ['Algodón', 'Bichón frisé', 'pequeno', 'tranquilo', 'excelente', quien('Jimena Toro'), 35, 'Piel sensible: shampoo de avena.', { neg: SPA }],
  ['Blanca', 'Samoyedo', 'grande', 'tranquilo', 'excelente', quien('Jimena Toro'), 35, 'Le asusta el secador fuerte.', { neg: SPA }],
  ['Cacao', 'Labrador', 'grande', 'energico', 'bueno', quien('Rubén Franco'), 80, '', { neg: SPA }],
  ['Frodo', 'Terranova', 'grande', 'tranquilo', 'excelente', quien('Alicia Marín'), 15, 'Dos toallas y paciencia.', { neg: SPA }],
  ['Moka', 'Poodle', 'mediano', 'tranquilo', 'bueno', quien('Alicia Marín'), 15, 'Corte de oso, sin tocar las orejas.', { neg: SPA }],
  ['Nico', 'Schnauzer', 'pequeno', 'reactivo', 'cuidado', quien('Álvaro Ochoa'), 50, 'Bozal para las uñas.', { neg: SPA }],
  ['Bono', 'Pastor collie', 'grande', 'energico', 'excelente', quien('Cristina Vélez'), 40, '', { neg: MANU }],
  ['Candela', 'Criollo', 'mediano', 'tranquilo', 'bueno', quien('Julio Arbeláez'), 65, 'Vive en un tercer piso sin ascensor.', { neg: MANU }],
  ['Duna', 'Galgo', 'grande', 'tranquilo', 'excelente', quien('Renata Bravo'), 20, 'Con abrigo si hace frío.', { neg: MANU }],
  ['Zoe', 'Poodle', 'pequeno', 'tranquilo', 'excelente', quien('Renata Bravo'), 20, '', { neg: MANU }],
  ['Pacho', 'Labrador', 'grande', 'tranquilo', 'excelente', quien('Samuel Restrepo'), 25, '', { neg: VET }],
  ['Niebla', 'Samoyedo', 'grande', 'tranquilo', 'bueno', quien('Lucía Hoyos'), 18, 'Dieta renal.', { neg: VET }],
  ['Canelo', 'Beagle', 'mediano', 'energico', 'bueno', quien('Fernando Cuartas'), 50, '', { neg: VET }],
  ['Perlita', 'Poodle', 'pequeno', 'tranquilo', 'excelente', quien('Inés Zuluaga'), 33, '', { neg: VET }],
].map(([nombre, raza, tamano, conducta, sociabilidad, dueno, certificado, tips, { neg = NORTE, ...mas } = {}], i) => ({ dueno, fila: { id: uuid('03', 101 + i), negocio_id: neg, nombre, raza, tamano, conducta, sociabilidad, compatible: conducta !== 'reactivo', tips: tips || null, certificado_salud: certificado === null ? null : dia(-certificado), activo: true, en_celo: false, enfermedad_contagiosa: false, ...mas } }))
const LOS_DE_ANTES = [[NORTE, 'Rocky', 'Luna', 'Max', 'Kira', 'Toby', 'Nala'], [SUR, 'Bruno', 'Mía', 'Zeus', 'Lola', 'Thor', 'Canela'], [CENTRO, 'Simón', 'Maya', 'Oreo', 'Coco'], [FREE, 'Bella', 'Pancho', 'Milo', 'Sasha']]
  .flatMap(([negocio_id, ...nombres]) => nombres.map((nombre) => ({ negocio_id, nombre }))).map((p, i) => ({ id: uuid('03', i + 1), ...p }))
const TODOS = [...LOS_DE_ANTES, ...perros.map((p) => p.fila)]
const ficha = (nombre) => TODOS.find((p) => p.nombre === nombre), perro = (nombre) => ficha(nombre).id

// ---- What is sold: name, kind, minutes, price, price of the month ----
const servicios = [
  [NORTE, 'Paseo individual', 'paseo', 60, 35000], [NORTE, 'Baño y cepillado', 'bano', 90, 48000], [NORTE, 'Guardería de día', 'guarderia', 480, 62000], [NORTE, 'Corte de uñas', 'corte', 30, 25000],
  [NORTE, 'Plan mensual de paseos', 'paseo', 60, 0, 320000], [NORTE, 'Concentrado adulto 3 kg', 'comida', 0, 74000], [NORTE, 'Arnés acolchado', 'accesorio', 0, 58000], [NORTE, 'Galletas de avena', 'comida', 0, 16000],
  [FREE, 'Baño en casa', 'bano', 60, 40000], [FREE, 'Plan mensual', 'paseo', 60, 0, 280000],
  [SUR, 'Paseo individual', 'paseo', 60, 38000], [SUR, 'Baño con secado', 'bano', 90, 52000], [SUR, 'Guardería de día', 'guarderia', 540, 58000], [SUR, 'Adiestramiento básico', 'adiestramiento', 60, 70000],
  [SUR, 'Plan mensual', 'paseo', 60, 0, 340000], [SUR, 'Snack de salmón', 'comida', 0, 18000], [SUR, 'Correa reflectiva', 'accesorio', 0, 45000],
  [CENTRO, 'Paseo individual', 'paseo', 60, 30000], [CENTRO, 'Baño en seco', 'bano', 45, 28000], [CENTRO, 'Plan mensual', 'paseo', 60, 0, 300000],
  [SPA, 'Baño y cepillado', 'bano', 75, 50000], [SPA, 'Baño medicado', 'bano', 90, 65000], [SPA, 'Corte de uñas', 'corte', 30, 25000], [SPA, 'Guardería de día', 'guarderia', 540, 60000], [SPA, 'Adiestramiento en grupo', 'adiestramiento', 60, 45000],
  [SPA, 'Control veterinario', 'veterinaria', 30, 70000], [SPA, 'Shampoo de avena', 'accesorio', 0, 32000], [SPA, 'Concentrado cachorro 2 kg', 'comida', 0, 56000], [SPA, 'Cama mediana', 'accesorio', 0, 120000],
  [MANU, 'Paseo grupal', 'paseo', 60, 20000], [MANU, 'Paseo largo', 'paseo', 120, 36000], [MANU, 'Plan mensual', 'paseo', 60, 0, 290000],
  [VET, 'Consulta general', 'veterinaria', 30, 80000], [VET, 'Vacunación', 'veterinaria', 20, 95000], [VET, 'Limpieza dental', 'veterinaria', 90, 220000], [VET, 'Baño medicado', 'bano', 60, 60000], [VET, 'Corte de uñas', 'corte', 15, 20000],
  [VET, 'Concentrado renal 2 kg', 'comida', 0, 98000], [VET, 'Concentrado cachorro 2 kg', 'comida', 0, 54000], [VET, 'Galletas de pollo', 'comida', 0, 14000], [VET, 'Snack de salmón', 'comida', 0, 19000], [VET, 'Shampoo hipoalergénico', 'accesorio', 0, 36000],
  [VET, 'Arnés acolchado', 'accesorio', 0, 62000], [VET, 'Correa reflectiva', 'accesorio', 0, 44000], [VET, 'Cama grande', 'accesorio', 0, 150000], [VET, 'Pelota de caucho', 'accesorio', 0, 17000], [VET, 'Plato de acero', 'accesorio', 0, 28000],
].map(([neg, nombre, tipo, duracion_min, precio, mensual = 0], i) => ({ fila: { id: uuid('05', 101 + i), negocio_id: neg, nombre, tipo, duracion_min, modelo_cobro: mensual ? 'mensual' : 'por_uso', activo: true }, tarifa: { servicio_id: uuid('05', 101 + i), negocio_id: neg, precio, precio_mensual: mensual } }))
const servicio = (nombre, neg = NORTE) => servicios.find((s) => s.fila.nombre === nombre && s.fila.negocio_id === neg).fila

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
  [uuid('04', 3), SUR, , , , , , LV, ['Apolo', 'Chispa', 'Perla', 'Tito', 'Lila']], // with its three from before, the eight that fit
  [uuid('04', 4), SUR, , , , , , LV, ['Dante', 'Marley']], [uuid('04', 5), CENTRO, , , , , , LV, ['Arequipe']],
  [uuid('04', 109), SUR, 'Tarde Laureles', 'Laureles', '16:30', 'purple', ESTEBAN, ['mar', 'jue', 'sab'], ['Zeus', 'Lola', 'Perla']],
  [uuid('04', 110), SUR, 'Sábado Arví', 'Parque Arví', '08:00', 'green', JULIAN_C, ['sab'], ['Apolo', 'Canela', 'Tito', 'Chispa']],
  [uuid('04', 111), SUR, 'Noche Poblado', 'El Poblado', '19:00', 'blue', null, ['mar', 'jue'], ['Dante', 'Thor']],
  [uuid('04', 112), CENTRO, 'Tarde Macarena', 'La Macarena', '17:00', 'orange', LORENA, LV, ['Panela', 'Sol', 'Oreo']],
  [uuid('04', 113), MANU, 'Salida Belén', 'Belén', '07:00', 'teal', MANUELA, LV, ['Bono', 'Candela', 'Duna']], [uuid('04', 114), MANU, 'Domingo al parque', 'La Mota', '09:00', 'yellow', MANUELA, ['dom'], ['Zoe', 'Bono']],
]
const membresias = salidas.flatMap(([grupo, , , , , , , dias, nombres]) => nombres.map((n) => [grupo, perro(n), dias]))
  .map(([grupo_id, perro_id, dias], i) => ({ id: uuid('07', 101 + i), grupo_id, perro_id, activo: true, recurrencia: { tipo: 'semanal', dias }, fecha_desde: DESDE, fecha_hasta: HASTA }))

// ---- Apart from the outings: baths, daycare, haircuts and purchases. Days from the first time this runs. ----
const suelta = ([p, s, n, hora, cuidador_id, cantidad], id) => { const sv = servicio(s, ficha(p).negocio_id); return { id: uuid('06', id), negocio_id: sv.negocio_id, perro_id: perro(p), servicio_id: sv.id, tipo: sv.tipo, cuidador_id, fecha: dia(n), estado: cantidad ? 'finalizado' : 'programado', detalle: cantidad ? { cantidad } : { hora, duracion: sv.duracion_min } } }
const sueltas = [
  ['Nina', 'Baño y cepillado', 2, '10:00', JULIAN], ['Bimba', 'Guardería de día', 1, '08:00', null], ['Trufa', 'Corte de uñas', 3, '14:00', ANDREA], ['Kiwi', 'Baño y cepillado', 1, '11:30', null],
  ['Balto', 'Paseo individual', 1, '18:00', JULIAN], ['Lupe', 'Baño y cepillado', 7, '09:30', ANDREA], ['Simba', 'Guardería de día', 8, '08:00', null], ['Duque', 'Paseo individual', 6, '07:30', SANTIAGO],
  ['Nina', 'Baño y cepillado', -20, '10:00', JULIAN], ['Olivia', 'Corte de uñas', -12, '15:00', ANDREA], ['Bimba', 'Guardería de día', -8, '08:00', JULIAN], ['Frida', 'Paseo individual', -5, '18:00', JULIAN],
  ['Nina', 'Galletas de avena', -6, '', null, 2], ['Bimba', 'Concentrado adulto 3 kg', -3, '', null, 1], ['Pepa', 'Arnés acolchado', -1, '', null, 1], ['Mora', 'Baño en casa', 4, '09:00', CAMILO],
  ['Rocky', 'Baño y cepillado', 0, '18:30', JULIAN], ['Rocky', 'Guardería de día', 6, '08:00', null], ['Luna', 'Corte de uñas', 5, '10:30', ANDREA], ['Nina', 'Guardería de día', 13, '08:00', JULIAN],
  ['Bruno', 'Baño con secado', 0, '18:00', DANIELA_O], ['Zeus', 'Guardería de día', 1, '08:00', null], ['Thor', 'Adiestramiento básico', 3, '11:00', JULIAN_C], ['Apolo', 'Paseo individual', 5, '18:00', ESTEBAN], ['Mía', 'Baño con secado', 7, '10:00', DANIELA_O],
  ['Lola', 'Baño con secado', -6, '10:00', DANIELA_O], ['Canela', 'Guardería de día', -10, '08:00', JULIAN_C], ['Chispa', 'Adiestramiento básico', -3, '11:00', ESTEBAN], ['Mía', 'Snack de salmón', -2, '', null, 3], ['Dante', 'Correa reflectiva', -9, '', null, 1],
  ['Simón', 'Baño en seco', 1, '11:00', FELIPE], ['Maya', 'Paseo individual', 5, '15:00', LORENA], ['Oreo', 'Baño en seco', -7, '11:00', FELIPE], ['Duna', 'Paseo largo', 3, '15:00', MANUELA], ['Zoe', 'Paseo largo', -4, '15:00', MANUELA],
  ['Algodón', 'Shampoo de avena', -5, '', null, 1], ['Cacao', 'Concentrado cachorro 2 kg', -2, '', null, 2], ['Moka', 'Cama mediana', -11, '', null, 1],
  // The business that sells no walks: three weeks behind and three ahead, a few appointments every day but Sunday.
  ...Array.from({ length: 43 }, (_, i) => i - 21).filter((n) => new Date(dia(n)).getUTCDay() !== 0).flatMap((n) => {
    const turno = (lista, salto = 0) => lista[(n + 210 + salto) % lista.length], suyos = ['Algodón', 'Blanca', 'Cacao', 'Frodo', 'Moka', 'Nico']
    return [[turno(suyos), turno(['Baño y cepillado', 'Corte de uñas', 'Baño medicado']), n, '09:00', OSCAR], [turno(suyos, 1), 'Guardería de día', n, '08:00', CAROLINA], [turno(suyos, 2), turno(['Control veterinario', 'Adiestramiento en grupo']), n, '14:00', n > 0 ? null : CAROLINA], [turno(suyos, 3), 'Baño y cepillado', n, '16:00', OSCAR]]
  }),
].map((s, i) => suelta(s, 101 + i))
// The shop and vet, apart: the list above has a different length each day.
sueltas.push(...[
  ['Pacho', 'Vacunación', -12, '09:00', null], ['Niebla', 'Consulta general', -9, '10:00', null], ['Canelo', 'Limpieza dental', -6, '08:30', null], ['Perlita', 'Baño medicado', -4, '11:00', null], ['Niebla', 'Consulta general', 3, '10:00', null],
  ['Perlita', 'Corte de uñas', 4, '15:00', null], ['Canelo', 'Vacunación', 7, '09:00', null], ['Niebla', 'Concentrado renal 2 kg', -8, '', null, 2], ['Pacho', 'Pelota de caucho', -5, '', null, 1], ['Perlita', 'Shampoo hipoalergénico', -2, '', null, 1],
].map((s, i) => suelta(s, 901 + i)))

const resenas = [ // author, stars, text, state
  [NORTE, cliente(0), 5, 'Bimba llega feliz y cansada. Siempre avisan a la hora.', 'aprobada'], [NORTE, cliente(1), 4, 'Muy cumplidos con los horarios y con el calor de Duque.', 'aprobada'],
  [NORTE, cliente(4), 5, 'Nos mandan fotos en cada salida, da mucha tranquilidad.', 'aprobada'], [NORTE, cliente(9), 5, 'Santiago y su equipo tienen toda la paciencia del mundo.', 'pendiente'],
  [NORTE, cliente(3), 3, 'Buen servicio, aunque un par de veces llegaron diez minutos tarde.', 'pendiente'], [FREE, cliente(10), 5, 'Camilo conoce a Mora como si fuera suya.', 'aprobada'], [FREE, cliente(11), 5, 'Tango vuelve tranquilo a casa. Recomendado.', 'pendiente'],
  [SUR, quien('Verónica Salas'), 5, 'Apolo y Chispa salen corriendo cuando oyen el timbre. Muy buen equipo.', 'aprobada'], [SUR, quien('Hernán Duarte'), 4, 'Le tuvieron paciencia a Dante hasta que se acostumbró al grupo.', 'aprobada'],
  [SUR, quien('Adriana Cely'), 2, 'Una tarde nadie avisó que el paseo se corría una hora.', 'pendiente'], [CENTRO, quien('Rafael Nieto'), 5, 'Arequipe duerme como un bebé después del paseo.', 'aprobada'], [CENTRO, quien('Pilar Acosta'), 1, 'Compren seguidores en mi página, muy barato.', 'rechazada'],
  [SPA, quien('Jimena Toro'), 5, 'Algodón quedó hermoso y sin una sola irritación.', 'aprobada'], [SPA, quien('Alicia Marín'), 5, 'A Frodo le dedican el tiempo que necesita un perro de ese tamaño.', 'aprobada'], [SPA, quien('Rubén Franco'), 4, 'Buena guardería. Me gustaría recibir más fotos del día.', 'pendiente'],
  [MANU, quien('Cristina Vélez'), 5, 'Manuela siempre llega puntual y nos cuenta cómo le fue a Bono.', 'aprobada'],
  // The page of a business shows its reviews from three on whose authors let their name be seen.
  [NORTE, cliente(2), 5, 'Simba espera el arnés desde temprano. Lo conocen muy bien.', 'aprobada'], [NORTE, cliente(7), 4, 'Lupe vuelve tranquila y con las patas limpias.', 'aprobada'],
  [VET, quien('Samuel Restrepo'), 5, 'Vacunaron a Pacho sin que se diera cuenta y salimos con todo de la tienda.', 'aprobada'], [VET, quien('Lucía Hoyos'), 5, 'Explican cada examen con calma. Niebla mejoró mucho con la dieta.', 'aprobada'],
  [VET, quien('Fernando Cuartas'), 4, 'Muy buena atención; los sábados hay que llegar temprano.', 'aprobada'],
].map(([negocio_id, autor_id, rating, texto, estado], i) => ({ negocio_id, autor_id, rating, texto, estado, publicar_nombre: i % 2 === 0 || i > 15, ...(estado !== 'pendiente' && { moderated_at: `${dia(-3)}T15:00:00Z`, moderated_by: DUENO[negocio_id], motivo_rechazo: estado === 'rechazada' ? 'falsa_o_spam' : null }) }))
const incidentes = [
  [NORTE, 'Lupe', 'lesion', 'Se cortó una almohadilla con un vidrio en el parque. Se limpió, se vendó y se avisó a su familia.', -9, ANDREA], [NORTE, 'Pepa', 'pelea', 'Gruñó a otro perro en la esquina de la 60. Se separaron a tiempo; sin heridas.', -4, JULIAN],
  [FREE, 'Tango', 'salud', 'Vomitó al final del paseo. Descansó y tomó agua; se avisó a su familia.', -6, CAMILO],
  [SUR, 'Thor', 'pelea', 'Se trenzó con otro perro por un palo. Un rasguño en la oreja, limpiado en el momento.', -5, JULIAN_C], [CENTRO, 'Coco', 'otro', 'Se soltó del collar en la plaza y volvió solo al llamarlo. Se cambió el collar por un arnés.', -8, FELIPE],
  [SPA, 'Nico', 'lesion', 'Una uña quedó corta y sangró un poco. Se puso polvo cicatrizante y se avisó a su familia.', -7, OSCAR],
].map(([negocio_id, p, tipo, descripcion, n, reportado_por], i) => ({ id: uuid('08', 101 + i), negocio_id, perro_id: perro(p), tipo, descripcion, reportado_por, created_at: `${dia(n)}T16:20:00Z` }))
// What the public page of each business says; "Huellas Nuevas" has none yet.
const paginas = [ // business, headline, phrase, who they are, city, address of the shop
  [NORTE, 'Paseos que dan gusto', 'Siempre a tiempo', 'Somos un equipo de paseadores de Bogotá. Salimos en grupos pequeños, avisamos al recoger y al entregar, y mandamos fotos de cada salida.', 'Bogotá', ''],
  [SUR, 'Paseos y guardería', 'Al aire libre', 'Paseos en El Poblado, Envigado y Laureles, guardería de día y adiestramiento básico.', 'Medellín', ''],
  [CENTRO, 'Cola feliz, perro feliz', 'Cerca de ti', 'Paseos cortos por el centro, con grupos de máximo cinco perros.', 'Bogotá', ''],
  [FREE, 'Tu perro, mi paseo', 'Uno a uno', 'Paseo perros del barrio desde hace seis años. Los conozco por su nombre.', 'Bogotá', ''],
  [SPA, 'Spa y guardería', 'Patas limpias', 'Baños, cortes y guardería con patio. También consulta veterinaria con cita.', 'Medellín', 'Circular 73 # 39-20'],
  [MANU, 'Paseos largos', 'Sin afán', 'Paseos por Belén y La Mota, también los domingos.', 'Medellín', ''],
  [VET, 'Tienda y veterinaria', 'Todo en un lugar', 'Consulta, vacunas y una tienda con lo que tu perro necesita cada día. Atendemos de lunes a sábado en El Poblado.', 'Medellín', 'Carrera 43A # 7-50'],
].map(([negocio_id, titular, frase, presentacion, ciudad, direccion]) => ({ negocio_id, publicada: true, titular, frase, presentacion, ciudad, direccion, whatsapp: '573000000000', instagram: '' }))
const DESCRIPCIONES = {
  'Paseo grupal': 'Salida en grupo pequeño, con recogida en la puerta.', 'Paseo individual': 'Un paseador solo para tu perro, a su ritmo.', 'Paseo largo': 'Dos horas, con parada para tomar agua.', 'Plan mensual': 'Las salidas fijas del mes en un solo pago.', 'Plan mensual de paseos': 'Las salidas fijas del mes en un solo pago.',
  'Baño y cepillado': 'Baño, secado, cepillado y limpieza de orejas.', 'Baño con secado': 'Baño con agua tibia y secado a mano.', 'Baño en seco': 'Espuma sin enjuague, para perros que le temen al agua.', 'Baño en casa': 'Llevo todo lo necesario a tu casa.', 'Baño medicado': 'Con el shampoo que indique el veterinario.', 'Corte de uñas': 'Corte y limado, sin dolor.',
  'Guardería de día': 'Juego, siesta y dos salidas al patio.', 'Adiestramiento básico': 'Sentado, quieto y caminar sin jalar.', 'Adiestramiento en grupo': 'Una hora con otros perros y un entrenador.', 'Control veterinario': 'Revisión general y peso.', 'Consulta general': 'Revisión completa con historia clínica.', 'Vacunación': 'Vacuna y carné al día.', 'Limpieza dental': 'Con valoración previa.',
  'Concentrado adulto 3 kg': 'Pollo y arroz, para perros de más de un año.', 'Concentrado cachorro 2 kg': 'Croqueta pequeña, hasta los doce meses.', 'Concentrado renal 2 kg': 'Para perros con dieta renal. Pregunta antes a tu veterinario.', 'Galletas de avena': 'Horneadas, sin sal ni azúcar. Bolsa de 300 g.', 'Galletas de pollo': 'Crujientes, para premiar. Bolsa de 250 g.', 'Snack de salmón': 'Tiras deshidratadas de salmón. 100 g.',
  'Arnés acolchado': 'Pecho acolchado y dos puntos para la correa. Tallas S a XL.', 'Correa reflectiva': 'Dos metros, se ve de noche.', 'Shampoo de avena': 'Para piel sensible. 500 ml.', 'Shampoo hipoalergénico': 'Sin perfume ni colorantes. 400 ml.', 'Cama mediana': 'Funda lavable. 70 × 50 cm.', 'Cama grande': 'Espuma firme y funda lavable. 100 × 70 cm.', 'Pelota de caucho': 'Rebota y flota. 7 cm.', 'Plato de acero': 'Base antideslizante. 1 litro.',
}
const PAREJAS = [['Pepa', 'Mostaza', 'cuidado', 'reactividad', 'Se gruñen por la pelota.'], ['Balto', 'Rocky', 'no_tolera', 'agresion', 'Nunca juntos en el ascensor.'], ['Trufa', 'Bimba', 'tolera', '', 'Juegan bien si hay espacio.'], ['Thor', 'Zeus', 'cuidado', 'reactividad', 'Uno adelante y el otro atrás.'], ['Dante', 'Tito', 'no_tolera', 'agresion', 'Tito lo provoca. En salidas distintas.']]

async function personas() {
  for (const p of gente) {
    const { error } = await db.auth.admin.createUser({ id: p.id, email: p.email, password: PASSWORD, email_confirm: true, user_metadata: { nombre: p.nombre } })
    if (error && !/already|exists|registered/i.test(error.message)) throw new Error(`create ${p.email}: ${error.message}`)
  }
  ok(await db.from('negocios').upsert(negocios.map((n) => n.fila), { ignoreDuplicates: true }), 'negocios')
  ok(await db.from('negocio_identidad').upsert(negocios.map((n) => n.legal), { ignoreDuplicates: true }), 'negocio_identidad')
  const ya = ok(await db.from('profiles').select('id').in('id', gente.map((p) => p.id)).not('negocio_id', 'is', null), 'profiles').map((p) => p.id)
  const nuevas = gente.filter((p) => !ya.includes(p.id)) // a name or a phone changed in the app stays
  ok(await db.from('profiles').upsert(nuevas.map((p) => ({ id: p.id, negocio_id: p.neg, rol: p.rol, nombre: p.nombre, verificado: p.rol === 'paseador' }))), 'profiles')
  ok(await db.from('contactos').upsert(nuevas.map((p) => ({ user_id: p.id, negocio_id: p.neg, rol: p.rol, telefono: p.telefono })), { onConflict: 'user_id' }), 'contactos')
  ok(await db.from('consentimientos').upsert(gente.map((p) => ({ user_id: p.id, policy_version: POLITICA_VERSION })), { onConflict: 'user_id,policy_version', ignoreDuplicates: true }), 'consentimientos')
  ok(await db.from('aceptaciones').upsert([...gente.filter((p) => p.rol === 'cliente').map((p) => ({ user_id: p.id, tipo: 'aviso_rol', negocio_id: p.neg, version: AVISO_ROL_VERSION })), ...negocios.map((n) => ({ user_id: n.fila.owner_id, tipo: 'terminos_negocio', negocio_id: n.fila.id, version: TERMINOS_NEGOCIO_VERSION }))], { onConflict: 'user_id,tipo,negocio_id,version', ignoreDuplicates: true }), 'aceptaciones')
  ok(await db.from('nomina').upsert([[SANTIAGO, 1500000], [VALENTINA, 1450000], [JULIAN, 1300000], [JULIAN_C, 1400000, SUR], [DANIELA_O, 1450000, SUR], [ESTEBAN, 900000, SUR], [FELIPE, 1350000, CENTRO], [OSCAR, 1600000, SPA], [CAROLINA, 1550000, SPA]].map(([user_id, salario_fijo, negocio_id = NORTE]) => ({ user_id, negocio_id, salario_fijo })), { ignoreDuplicates: true, onConflict: 'user_id' }), 'nomina')
}

async function catalogo() {
  ok(await db.from('servicios').upsert(servicios.map((s) => s.fila), { ignoreDuplicates: true }), 'servicios')
  ok(await db.from('tarifas').upsert(servicios.map((s) => s.tarifa), { ignoreDuplicates: true }), 'tarifas')
  ok(await db.from('perros').upsert(perros.map((p) => p.fila), { ignoreDuplicates: true }), 'perros') // what was edited in the app stays
  ok(await db.from('perro_duenos').upsert(perros.map((p) => ({ perro_id: p.fila.id, dueno_id: p.dueno, rol: 'principal', estado: 'activo' })), { onConflict: 'perro_id,dueno_id', ignoreDuplicates: true }), 'perro_duenos')
  const paseo = { [NORTE]: uuid('05', 1), [SUR]: uuid('05', 2), [CENTRO]: uuid('05', 3), [FREE]: uuid('05', 4), [MANU]: servicio('Paseo grupal', MANU).id }
  ok(await db.from('grupos').upsert(salidas.filter((s) => s[2]).map(([id, negocio_id, nombre, zona, hora, color, cuidador_id]) => ({ id, negocio_id, nombre, zona, hora, color, cuidador_id, servicio_id: paseo[negocio_id], duracion_min: 60, activo: true })), { ignoreDuplicates: true }), 'grupos')
  ok(await db.from('grupo_membresias').upsert(membresias, { onConflict: 'grupo_id,perro_id', ignoreDuplicates: true }), 'grupo_membresias')
  ok(await db.from('prestaciones').upsert(sueltas.filter((s) => s.fecha !== CIERRES[s.negocio_id]?.[0]), { ignoreDuplicates: true }), 'prestaciones')
  ok(await db.from('resenas').upsert(resenas, { onConflict: 'negocio_id,autor_id', ignoreDuplicates: true }), 'resenas')
  ok(await db.from('negocio_paginas').upsert(paginas, { ignoreDuplicates: true }), 'negocio_paginas')
  ok(await db.from('incidentes').upsert(incidentes, { ignoreDuplicates: true }), 'incidentes')
  ok(await db.from('propuestas').upsert([
    { id: uuid('09', 101), negocio_id: NORTE, perro_id: perro('Nina'), tipo: 'reserva', servicio_id: servicio('Corte de uñas').id, fecha: dia(9), creado_por: LAURA },
    { id: uuid('09', 102), negocio_id: NORTE, perro_id: perro('Lupe'), tipo: 'reserva', servicio_id: servicio('Guardería de día').id, fecha: dia(10), creado_por: LAURA },
  ], { ignoreDuplicates: true }), 'propuestas')
  // Pickup points on streets and parks of each area, not on anybody's door.
  const BASE = { [SUR]: [6.178, -75.592], [CENTRO]: [4.596, -74.076], [SPA]: [6.238, -75.606], [MANU]: [6.222, -75.614], [VET]: [6.209, -75.571] }
  const punto = (id, negocio_id, i, nota) => { const [lat, lng] = BASE[negocio_id] ?? [4.665, -74.055], k = BASE[negocio_id] ? 0.4 : 1; return { perro_id: id, negocio_id, lat: lat + (i % 6) * 0.0085 * k, lng: lng + (i % 5) * 0.0055 * k, nota } }
  ok(await db.from('perro_recogida').upsert([...LOS_DE_ANTES.map((p, i) => punto(p.id, p.negocio_id, i + 3, 'Portería')), ...perros.filter((p, i) => i % 5 !== 4).map((p, i) => punto(p.fila.id, p.fila.negocio_id, i, i % 2 ? 'Portería, torre 2' : ''))], { ignoreDuplicates: true }), 'perro_recogida')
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
  update public.negocios set zonas = '["El Poblado","Envigado","Laureles","Parque Arví"]' where id = '${SUR}' and zonas = '[]';
  update public.negocios set zonas = '["La Candelaria","La Macarena"]' where id = '${CENTRO}' and zonas = '[]';
  update public.servicios s set descripcion = v.d from (values ${Object.entries(DESCRIPCIONES).map(([n, d]) => `('${n}', '${d}')`).join(', ')}) v(n, d)
   where s.nombre = v.n and s.negocio_id::text like 'dede0002-%' and coalesce(s.descripcion, '') = '';
  update public.grupo_membresias m set fecha_hasta = '${HASTA}' from public.grupos g
   where g.id = m.grupo_id and g.negocio_id::text like 'dede0002-%' and m.fecha_hasta < '${HASTA}' and m.activo;
  ${PAREJAS.map(([a, b, nivel, motivo, nota]) => [[a, b], [b, a]].map(([x, y]) => { const [i, j] = [x, y].map(perro); return `update public.perros set incompatibles = incompatibles || '${JSON.stringify([{ id: j, nivel, motivo, nota }])}'::jsonb where id = '${i}' and not incompatibles @> '[{"id":"${j}"}]';` }).join('\n  ')).join('\n  ')}

  -- The month behind and what already left today, and the eight weeks ahead with the agenda's own function.
  insert into public.prestaciones (negocio_id, perro_id, servicio_id, grupo_id, tipo, cuidador_id, fecha, estado, detalle)
  select g.negocio_id, m.perro_id, g.servicio_id, g.id, 'paseo', g.cuidador_id, d::date, case when d::date = v_ahora::date then 'programado' else 'finalizado' end, jsonb_build_object('hora', g.hora, 'duracion', g.duracion_min, 'direccion', coalesce(g.zona, ''))
    from public.grupo_membresias m join public.grupos g on g.id = m.grupo_id
    cross join generate_series(date '${DESDE}', v_ahora::date, interval '1 day') d
   where g.negocio_id in ${EN} and m.id::text like 'dede0007-%' and m.activo and d::date >= m.fecha_desde and d::date + g.hora::time <= v_ahora and public.recurrencia_aplica(m.recurrencia, d::date)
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
            from public.prestaciones where negocio_id in ${EN} and detalle->>'hora' ~ '^[0-2][0-9]:[0-5][0-9]$') t
   where t.id = p.id and p.fecha <= v_ahora::date and t.fin <= v_ahora and (p.estado in ('programado', 'en_curso') or (p.estado = 'finalizado' and p.tipo = 'paseo' and not p.detalle ? 'hora_recibido'));
  -- What is out right now.
  update public.prestaciones p set estado = 'en_curso', detalle = p.detalle || jsonb_build_object('hora_recibido', p.detalle->>'hora')
    from public.perros d
   where d.id = p.perro_id and not d.en_celo and not d.enfermedad_contagiosa and p.negocio_id in ${EN} and p.estado = 'programado' and p.fecha = v_ahora::date and p.cuidador_id is not null
     and p.detalle->>'hora' ~ '^[0-2][0-9]:[0-5][0-9]$' and p.fecha + (p.detalle->>'hora')::time <= v_ahora;

  -- Charges: more than a week old, nearly all paid.
  update public.cobros c set cobrable = false from public.prestaciones p where p.id = c.prestacion_id and p.negocio_id in ${EN} and p.estado in ('cancelado', 'no_asistio') and c.cobrable;
  update public.cobros c set cobrado = true, confirmado_por = n.owner_id, confirmado_at = (p.fecha + 2)::timestamptz
    from public.prestaciones p join public.negocios n on n.id = p.negocio_id
   where p.id = c.prestacion_id and p.negocio_id in ${EN} and p.estado = 'finalizado' and p.fecha < v_ahora::date - 7 and c.cobrable and not c.cobrado and abs(hashtext(c.prestacion_id::text)) % 10 <> 0;

  -- Notices of the business, once.
  insert into public.notificaciones (id, negocio_id, tipo, ref_id, resumen, para, created_at) values
    ('${uuid('10', 1)}', '${NORTE}', 'reserva', '${uuid('06', 101)}', 'Nina · Baño y cepillado', 'office', now() - interval '40 minutes'),
    ('${uuid('10', 2)}', '${NORTE}', 'compra', '${uuid('06', 115)}', 'Pepa · Arnés acolchado', 'office', now() - interval '3 hours'),
    ('${uuid('10', 3)}', '${NORTE}', 'perro_nuevo', '${perro('Greta')}', 'Greta · Samoyedo', 'owner', now() - interval '1 day'),
    ('${uuid('10', 4)}', '${SUR}', 'reserva', '${sueltas.find((s) => s.perro_id === perro('Thor')).id}', 'Thor · Adiestramiento básico', 'office', now() - interval '25 minutes'),
    ('${uuid('10', 5)}', '${SUR}', 'compra', '${sueltas.find((s) => s.perro_id === perro('Mía') && s.estado === 'finalizado').id}', 'Mía · Snack de salmón', 'office', now() - interval '2 days'),
    ('${uuid('10', 6)}', '${SPA}', 'perro_nuevo', '${perro('Nico')}', 'Nico · Schnauzer', 'owner', now() - interval '5 hours')
  on conflict (id) do nothing;

  -- As the owner of each business: the monthly plans, the holiday and the invitations.
  for r in select * from (values
    ${[['Lupe', 'Plan mensual de paseos', 'paseador.nuevo@example.com', 'paseador'], ['Simba', 'Plan mensual de paseos', 'cliente.nueva@example.com', 'cliente'], ['Tango', 'Plan mensual', 'vecina.palermo@example.com', 'cliente'],
      ['Zeus', 'Plan mensual', 'paseadora.envigado@example.com', 'paseador'], ['Maya', 'Plan mensual', 'cliente.candelaria@example.com', 'cliente'], ['Bono', 'Plan mensual', 'vecino.belen@example.com', 'cliente']]
      .map(([p, plan, correo, rol]) => { const { id, negocio_id: n } = ficha(p); return `('${DUENO[n]}', '${n}'::uuid, '${id}'::uuid, '${servicio(plan, n).id}'::uuid, ${CIERRES[n] ? `date '${CIERRES[n][0]}', '${CIERRES[n][1]}'` : 'null::date, null'}, '${correo}', '${rol}')` }).join(',\n    ')}
    ) v(quien, negocio, perro, plan, cierre, nota, correo, rol) loop
    perform set_config('request.jwt.claims', json_build_object('sub', r.quien, 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', r.quien, true);
    if not exists (select 1 from public.suscripciones where perro_id = r.perro and estado = 'activa') then perform public.plan_mensual_activar(r.perro, r.plan); end if;
    if r.cierre is not null and not exists (select 1 from public.negocios n, jsonb_array_elements(n.cierres) c where n.id = r.negocio and c->>'desde' = r.cierre::text) and v_ahora::date <= r.cierre then
      perform public.negocio_cierre_agregar(r.cierre, r.cierre, r.nota);
    end if;
    if not exists (select 1 from public.invitaciones where email = r.correo and estado = 'pendiente' and expires_at > now()) then
      insert into public.invitaciones (negocio_id, rol, email, invitado_por, codigo_hash)
        select negocio_id, r.rol, r.correo, id, extensions.digest(gen_random_uuid()::text, 'sha256') from public.profiles where id = r.quien::uuid;
    end if;
  end loop;

  -- One proposal of each kind waiting for the answer of the client: Ana's Nina and Sofía's Bruno.
  for r in select * from (values ${[['Nina', 'Salida Chapinero', 'Salida Virrey', 'Paseo individual'], ['Bruno', 'Salida Envigado', 'Tarde Laureles', 'Adiestramiento básico']].map(([p, mover, sumar, sv]) => { const { id, negocio_id: n } = ficha(p); return `('${DUENO[n]}', '${n}'::uuid, '${id}'::uuid, '${mover}', '${sumar}', '${servicio(sv, n).id}'::uuid)` }).join(', ')}) v(quien, negocio, perro, mover, sumar, servicio)
   where not exists (select 1 from public.propuestas x where x.perro_id = v.perro and x.tipo = 'mover') loop
    perform set_config('request.jwt.claims', json_build_object('sub', r.quien, 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', r.quien, true);
    perform public.propuesta_crear('mover', r.perro, date '${prox(1)}', p_grupo => (select id from public.grupos where negocio_id = r.negocio and nombre = r.mover), p_modo => 'hoy');
    perform public.propuesta_crear('salida', r.perro, p_grupo => (select id from public.grupos where negocio_id = r.negocio and nombre = r.sumar), p_dias => array[6]);
    perform public.propuesta_crear('reserva', r.perro, date '${prox(6)}', p_servicio => r.servicio);
    perform public.propuesta_crear('reprogramar', r.perro, date '${prox(4, 6)}', p_prestacion => (select id from public.prestaciones where perro_id = r.perro and fecha = date '${prox(3)}' and tipo = 'paseo' and estado = 'programado' limit 1));
  end loop;
end $$;`)

await personas()
aprobar(...gente.map((p) => p.id)) // the document check is required to open a portal; an approved one stays as it is
await catalogo()
vida()
ok(await db.from('permisos').upsert([{ user_id: DANIELA, negocio_id: NORTE, finanzas: false, otorgado_por: LAURA }, { user_id: quien('Mónica Arias'), negocio_id: SUR, finanzas: true, otorgado_por: ANDRES }], { onConflict: 'user_id', ignoreDuplicates: true }), 'permisos')

for (const { id: neg, nombre } of ok(await db.from('negocios').select('id, nombre').in('id', LLENAS), 'negocios')) {
  const cuenta = async (tabla, q = (x) => x) => { const { count, error } = await q(db.from(tabla).select('*', { count: 'exact', head: true }).eq('negocio_id', neg)); if (error) throw new Error(`${tabla}: ${error.message}`); return count }
  const estados = {}
  for (const e of ['finalizado', 'en_curso', 'programado', 'no_asistio', 'cancelado']) estados[e] = await cuenta('prestaciones', (x) => x.eq('estado', e))
  console.log(nombre, { personas: await cuenta('profiles'), perros: await cuenta('perros'), salidas: await cuenta('grupos'), servicios: await cuenta('servicios'), planes: await cuenta('suscripciones'), resenas: await cuenta('resenas'), ...estados })
  if (!estados.programado || !estados.finalizado) throw new Error(`${nombre}: sin historia o sin agenda`)
}
console.log(gente.filter((p) => p.tag !== 'cliente').map((p) => `${p.tag.padEnd(9)} ${p.nombre.padEnd(16)} ${p.email}`).join('\n'))
await import('./seed_demo_fotos.mjs') // with FOTOS_URL, a photo for the dogs that have none
