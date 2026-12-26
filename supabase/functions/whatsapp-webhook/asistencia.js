// Reads the day's attendance the way each person writes it: lists, sentences, marks, typos, nicknames
// (docs/sdd/TASK-031.md). Fixed rules, no AI: it looks in the text for the dogs of that day (ctx, from the RPC
// whatsapp_contexto) and for the words that say whether each one went out. What is not clear is returned to be asked,
// never guessed: a walk marked as done is charged to the client.
import { REALES } from './comunes.js'
import { cercanos, distancia, norm, otraVocal, sonido } from './parser.js'

const P = (s) => new Set(s.trim().split(/\s+/))

// ---- vocabulary ------------------------------------------------------------------------------------------------
const SALIO = P(`salio salieron salimos sali salido salidos fue fueron fuimos vino vinieron asistio asistieron estuvieron pasearon
  paseamos pasee paseado paseada paseados paseadas saque sacamos sacaron caminaron caminamos entregue entregamos entregado
  entregada entregados entregadas pasiaron pasiamos pasie termine terminamos terminaron terminado terminada terminados terminadas`)
const BIEN = P('si ok okay okey listo lista listos listas hecho hecha hechos hechas presente presentes done')  // only after a name, or as "Sí: …"
const FALTO = P(`falto faltaron cancelo cancelaron cancelado cancelada cancelados canceladas ausente ausentes ausencia ausencias
  inasistencia inasistencias tampoco`)
const MENOS = P('menos excepto salvo excepcion quitando sin')               // only before a dog or an outing ("sin novedad" is not one)
// Still to happen, or said with doubt: never a record.
const QUIZA = P(`voy vamos va van vaya iba iban sale salen salgo salir saldra saldran falta faltan faltara faltaran pendiente
  pendientes casi creo quiza quizas talvez todavia aun sacar saca saco sacando recoger recogi recogimos recojo recogiendo saliendo
  paseando esperando estuvo olvide cuando apenas dudo sino saliera salieran fuera fueran sera seran seria parece supongo imagino pienso
  probablemente posiblemente seguramente aparentemente dizque ojala espero debe deben debio debieron deberia podria podrian deje dejamos
  llevo llevamos avisame avisenme avisanos dime digame diganme confirmame confirmenme cuentame sabes saben pregunta preguntan`)
const ENTREGA = /^entreg(ue|amos|ad[oa]s?)$/
const DUDOSO = /^(pued[ae] que|ni se|no e|lo mejor|de pronto|tal vez|quien sabe|ni idea|por si|a ver|en caso|hay que|se supone|no creo|no se|no sabemos)$/
// What may follow "no" for it to mean that the dog did not go out: "no la saqué", "no pudo ir", "no me abrieron".
const ENTRE_NO = P(`se me le les lo la los las nos hoy ya a pudo pudieron pude pudimos puede pueden quiso quisieron quiere quieren
  alcanzo alcanzaron alcance dejo dejaron va van poder podido`)
const TRAS_NO = P(`llevo llevar lleve llevamos recojo recoger recogi recogen sale salen salga salgan saliera salieran ir ira iran viene vienen venir vendra vendran salir saldra saldran asiste asistir asistira sacar saco
  saca pasear bajo bajaron llego llegaron conte`)
const FUTURO = /^(sal(e|en|ga|gan|ir|dra|dran)|va|van|ira|iran|vien|vien?en?|vendra|vendran|asist(e|ir|ira)|pued|quier)/   // "el jueves no sale": the next one
// After "no salió" these change what is denied: "no salió hasta las 10", "no salió sola", "no salió muy bien".
const MATIZ = P(`hasta mas tan tanto muy mucho mucha bien mal sola solo solos solas con temprano tarde puntual feliz felices contento
  contenta contentos contentas`)
const NO_ESTABA = P('esta estan estaba estaban abrio abrieron contesto contestaron respondio respondieron aparecio aparecieron habia entrego entregaron')
const EXCUSA = P(`enfermo enferma enfermos enfermas enfermito enfermita malito malita maluco maluca indispuesto indispuesta
  incapacitado incapacitada veterinario veterinaria vet clinica viaje viajo viajaron viajando vacaciones finca mudanza mudando
  mudaron cirugia operaron operado operada celo vacuna vacunas lluvia lloviendo llovio aguacero quedo quedaron cojo coja lesionado
  lesionada gripa gripe descansa descanso vuelve vuelven regresa regresan`)
const PORQUE = P('porque porq xq pq pk xk x por pues debido motivo')
const FRANJA = /^(manana|mediodia|tarde|noche)s?$/, HORAS = { manana: ['00:00', '12:00'], mediodia: ['11:00', '14:00'], tarde: ['12:00', '24:00'], noche: ['18:00', '24:00'] }
const PERSONA = P('senor senora senores dueno duena duenos duenas mama papa mami papi')     // "la señora de Nala salió" is not about Nala
const TODOS = P('todos todas toditos toditas')
const COMPLETO = P('completo completa completos completas completico completica completicos completicas')
const NINGUNO = P('ninguno ninguna nadie')
const GRUPO = P('grupo grupos gpo grp gr g')
const SALIDA = P('salida salidas paseo paseos turno ruta tanda vuelta recorrido caminata')
const HIZO = /^(hizo|hicieron|hicimos|realiz(o|aron|amos)|cumpli(o|eron|mos)|complet(o|aron|amos)|tuv(o|ieron))$/
const CUMPLIDO = /^(cumplid|realizad|terminad|hech|finalizad|complet)[oa]s?$/
const PLURAL = /(ron|mos|dos|das|tes|tan|van|len|cias)$/
const NUMERO = { uno: 1, primer: 1, primero: 1, primera: 1, dos: 2, segundo: 2, segunda: 2, tres: 3, tercer: 3, tercero: 3,
  tercera: 3, cuatro: 4, cuarto: 4, cuarta: 4, cinco: 5, quinto: 5, quinta: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 }
const numero = (n) => NUMERO[n] ?? (/^\d{1,2}(er|ro|ra|do|da|to|ta)?$/.test(n) ? parseInt(n) : null)
// Everyday words that say nothing about attendance; never taken for a misspelt dog ("mas" is not Max, "ola" is not Lola).
const COMUNES = P(`a al ante con contra de del desde donde en entre hacia para pa segun sobre tras el un una unos unas o u
  semana semanas veces punto junto juntos juntas mentira informo final finalmente fin sola solas solos ni que q k te mi mis tu tus su sus yo usted ustedes ella ellos ellas nosotros este esto estos estas ese esa eso esos esas aquel
  mas muy tan tanto poco poca mucho mucha muchos muchas bn bien mal mejor peor solo solamente ademas igual aqui aca alli alla ahi
  seis siete ocho nueve diez once doce quince veinte treinta cuarenta cincuenta media
  ahora luego despues antes entonces como hasta siempre hola ola buenas buenos buen buena dia dias tarde tardes noche
  noches manana mananas mediodia temprano puntual rapido saludos gracias porfa porfavor favor jefe jefa don dona
  amigo amiga parce parcero vecino vecina jaja jajaja jajajaja jeje vale dale claro perfecto excelente super genial bueno perro
  perra perros perras perrito perrita perritos perritas peludo peludos peluditos canino caninos mascota mascotas consentidos
  reporte informe asistencia registro novedad novedades total hora horas minutos min am pm parque casa casas calle es son era eran
  ser estar hay hubo ha han he hemos tiene tienen tuvo tengo tenia tenian hace hizo hicieron hacer viene dice dijo dijeron digo
  mando envio paso pasa queda sabe miro mira haya sea toca toco todo toda nada algo alguien cada otro otra otros otras mismo misma
  cosa cosas juicioso juiciosa juiciosos juiciosas feliz felices contento contenta contentos contentas cansado cansados tranquilo
  tranquilos rico lindo linda lindos hermoso hermosos porto portaron comieron comio popo pipi agua correa enero febrero marzo abril
  mayo junio julio agosto septiembre octubre noviembre diciembre lunes martes miercoles jueves viernes sabado domingo ayer anoche
  solito solita solitos solitas bonito bonita bonitos bonitas ratito unico unica cita vienes venga ven chicos chicas perdon corrijo corrige correccion oye oiga listado minuto rato ratico
  hagale hagamole cierto disculpa disculpe disculpen disculpas pena bendiciones dios amen abrazo atentamente atte cordialmente sumerce mijo mija
  doctor doctora doc patron patrona pana panas veci socio socia uy ay pues reportando reporto confirmo confirmado normal normalidad compania cordial nop nope bno bnas bnos asi`)
// Next to a dog under a mark that is not its own ("Salieron: Nala, Toby muy juicioso") only these are harmless.
const ADORNO = P(`a al con hoy ya muy super bien todo juicioso juiciosa juiciosos juiciosas feliz felices contento contenta contentos
  contentas excelente perfecto genial lindo linda lindos hermoso hermosos perro perra perros perras perrito perrita perritos perritas
  gracias jefe jefa don dona minutos min hora horas am pm total ademas igual`)
// What may come right before a dog's name. A nickname that is an everyday word ("gorda", "nuevo") is the dog only there:
// "salió la gorda", not "está muy gorda" nor "collar nuevo".
const PRECEDE = new Set([...SALIO, ...BIEN, ...FALTO, ...MENOS, ...P(`el la los las mi a al y e ni no con solo solamente hoy tambien pero`)])
const SEMANA = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']
const CLAVES = [SALIO, FALTO, MENOS, QUIZA, ENTRE_NO, TRAS_NO, NO_ESTABA, EXCUSA, PORQUE, TODOS, COMPLETO, NINGUNO, GRUPO, SALIDA].flatMap((x) => [...x])
const CONOCIDAS = new Set([...CLAVES, ...BIEN, ...PERSONA, ...COMUNES, 'no', 'nunca', 'jamas', 'y', 'e', 'i', 'pero', 'aunque', 'tambien', 'demas', 'resto', ...Object.keys(NUMERO)])
// The words worth recognising when misspelt ("salieorn", "gurpo"); shorter ones would match anything.
const CORREGIBLES = [...CLAVES, 'tambien', 'mentira', 'perdon', 'corrijo', 'manana', 'antier', 'anoche', ...SEMANA].filter((w) => w.length > 4)
const esReal = (n) => REALES.has(n) || (n.length > 4 && REALES.has(n.replace(/e?s$/, '')))
const REALSONIDO = new Set([...REALES].map(sonido))
// The short forms of the chats.
const CORTAS = { tds: 'todos', tdos: 'todos', tdas: 'todas', tb: 'tambien', tbn: 'tambien', tmb: 'tambien', tmbn: 'tambien', tambn: 'tambien', qdo: 'quedo', sn: 'sin', cn: 'con', pro: 'pero', xro: 'pero', mnn: 'manana', mna: 'manana', nd: 'nada', dl: 'del', rta: 'ruta', grpo: 'grupo' }
const PORSONIDO = new Map([...CONOCIDAS].reverse().map((w) => [sonido(w), w]))
const suena = (n) => { const w = PORSONIDO.get(sonido(n)); return w && n.length > 1 && distancia(n, w) <= (w.length < 4 ? 1 : 2) ? w : undefined }

// ---- words -------------------------------------------------------------------------------------------------------
const TROZO = /\d{1,2}:\d\d|[\p{L}\p{N}]+|[¤¶§]|(?![\d#*])\p{Extended_Pictographic}|[✅✔☑✓🟢]|[❌✖✗✘❎🚫⛔🔴👎]|[👍👌]|[()?\n.!/|;,:=+&–—-]/gu
// Any other sign next to a dog is a status we do not know (⬜, 🏠, ⏳); faces, animals, hearts and hands are decoration.
const RARO = /(?![\u{1F600}-\u{1F634}\u{1F638}-\u{1F64F}\u{1F400}-\u{1F43F}\u{1F440}-\u{1F450}\u{1F493}-\u{1F49F}\u{1F90D}-\u{1F91F}\u{1F970}\u{1F973}\u{1FAE1}\u{1F9AE}\u{1F9B4}❤♥✨🎉🎄💪💯☀🌞🌳🌲🔥⭐🌟])\p{Extended_Pictographic}/u
const EMOJI = { si: /[✅✔☑✓🟢]/u, no: /[❌✖✗✘❎🚫⛔🔴👎]/u, bien: /[👍👌]/u }
const SIMBOLO = { ',': 'coma', '+': 'coma', '-': 'coma', '–': 'coma', '—': 'coma', '&': 'y', ':': 'dos', '=': 'dos', '(': '(', ')': ')', '?': '?' }

// Word endings that no dog's name has.
const VERBO = /(ando|iendo|aron|ieron|aban?|amos|imos|cion|ciones|mente|[aei]r(l[aeo]s?|se|me|nos))$/

// Dates written out ("24/12", "24 de diciembre", "el 24") become one sign: today ¤, yesterday ¶, another day §.
const MES = 'ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|mayo?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sept?(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?'
const FECHA = new RegExp(`\\b(\\d{1,2})(?:/(\\d{1,2})(?:/\\d{2,4})?(?!\\s*hora)|-(\\d{1,2})-\\d{2,4}|\\s+(?:de\\s+)?(${MES})(?:\\s+del?\\s+\\d{4})?)\\b`
  + `|\\b(${MES})\\s+(\\d{1,2})\\b|\\bel\\s+(\\d{1,2})\\b(?!\\s*(?::|am|pm|de la|grupo|perr))`, 'gi')
const MESES = 'ene feb mar abr may jun jul ago sep oct nov dic'.split(' ')
function fechas(texto, hoy) {
  const ayer = new Date(Date.parse(hoy) - 864e5).toISOString()
  return texto.replace(FECHA, (todo, d1, m1, m2, m3, m4, d2, d3) => {
    const d = Number(d1 ?? d2 ?? d3), m = m1 ?? m2 ? Number(m1 ?? m2) : MESES.indexOf((m3 ?? m4 ?? '').slice(0, 3).toLowerCase()) + 1
    if (d > 31 || m > 12 || (d3 && d < 6) || (m1 && ![0, 1, 11].includes((m - Number(hoy.slice(5, 7)) + 12) % 12))) return todo             // "3/4": three of four
    const es = (f) => d === Number(f.slice(8, 10)) && (!m || m === Number(f.slice(5, 7)))
    return (es(hoy) ? '¤' : es(ayer) ? '¶' : '§').padEnd(todo.length)
  })
}

// "a las seis y media", "el de las nueve" -> "a las 6:30", with the same length: the reasons are cut from the text by position.
const EN_LETRAS = 'una dos tres cuatro cinco seis siete ocho nueve diez once doce'.split(' ')
const horasDichas = (texto) => texto.replace(new RegExp(`\\b((?:a|de|tipo|desde) las? )(${EN_LETRAS.join('|')})(?: y (media|cuarto))?\\b`, 'gi'),
  (todo, antes, h, frac) => `${antes}${EN_LETRAS.indexOf(h.toLowerCase()) + 1}${{ media: ':30', cuarto: ':15' }[frac?.toLowerCase()] ?? ''}`.padEnd(todo.length))

// "Negrito", "Rockycito": the name without its diminutive. "Firu", "Choco": the only name that starts like that.
function carinoso(n, nombres) {
  const raices = ['it', 'cit', 'ecit', 'ic'].map((d) => n.match(new RegExp(`^(.{2,})${d}[oa]s?$`))?.[1]).filter(Boolean).map(sonido)
  const r = nombres.filter((x) => raices.includes(sonido(x.k)) || raices.includes(sonido(x.k).replace(/[aeiou]s?$/, '')))
  if (r.length || n.length < 4) return r
  const c = nombres.filter((x) => sonido(x.k).startsWith(sonido(n)))
  return new Set(c.map((x) => x.perro)).size === 1 ? c : []
}

// Each word as what it is: a dog (exact name, nickname, one word of a longer name, or the only one that sounds like it),
// a word of the vocabulary (also misspelt) or unknown.
function palabras(texto, ctx, lugares) {
  const nombres = [...new Set([...ctx.paseos.map((p) => p.perro), ...(ctx.perros ?? [])])].map((perro) => ({ k: norm(perro), perro }))
  const apodos = (ctx.apodos ?? []).map((a) => ({ k: norm(a.apodo), perro: a.perro, real: REALES.has(norm(a.apodo)) }))
  const partes = nombres.filter((x) => x.k.includes(' '))
    .flatMap((x) => x.k.split(' ').filter((w) => w.length > 2 && !CONOCIDAS.has(w)).map((k) => ({ k, perro: x.perro })))
  const listas = [nombres, apodos, partes], todos = listas.flat(), propios = [...nombres, ...apodos], compuestos = nombres.filter((x) => x.k.includes(' '))
  const unicos = (xs) => [...new Set(xs.map((x) => x.perro))]
  const c = [...texto.matchAll(TROZO)].map((m) => ({ n: norm(m[0]), s: m[0], a: m.index, b: m.index + m[0].length }))
  const out = []
  for (let i = 0; i < c.length; i++) {
    const { s, a, b } = c[i], una = c[i].n.replace(/(.)\1+/g, '$1')
    const propio = /^\p{Lu}\p{Ll}/u.test(s) && !!c[i - 1]?.n                                         // "menos Golfo y Rta": a capital in the middle is a name
    const n = !propio && (CONOCIDAS.has(una) || esReal(una)) && !CONOCIDAS.has(c[i].n) && !esReal(c[i].n) && !todos.some((x) => x.k === c[i].n) ? una : c[i].n                     // "siii", "lla"
    if (!n) { out.push({ t: 'simbolo', s, a, b }); continue }
    // Names of two or three words, and a name split by mistake ("kono r").
    let hecho = false
    for (let k = 3; k > 1 && !hecho; k--) {
      const w = c.slice(i, i + k)
      if (w.length < k || w.some((x) => !x.n)) continue
      const junto = w.map((x) => x.n).join(' ')
      const son = sonido(junto)
      let r = propios.filter((x) => sonido(x.k) === son && (x.k.includes(' ') || w.every((y) => !CONOCIDAS.has(y.n) && !(y.n.length < 3 && distancia(y.n, 'no') < 2))))
      if (!r.length) r = cercanos(junto, compuestos.filter((x) => x.k.split(' ').length === k), (x) => x.k).res
      if (r.length) { out.push({ t: 'perro', perros: unicos(r), a, b: w[k - 1].b }); i += k - 1; hecho = true }
    }
    if (hecho) continue
    let r = listas.map((l) => l.filter((x) => x.k === n && (!x.real || !c[i - 1]?.n || PRECEDE.has(c[i - 1].n)))).find((x) => x.length)
    if (r) { out.push({ t: 'perro', perros: unicos(r), a, b }); continue }
    if ((CORTAS[n] && !propio) || CONOCIDAS.has(n) || lugares.has(n) || /^\d/.test(n)) { out.push({ t: 'palabra', n: CORTAS[n] ?? n, a, b }); continue }
    const real = esReal(n) || (REALSONIDO.has(sonido(n)) && !todos.some((x) => sonido(x.k) === sonido(n))), corto = real || VERBO.test(n) ? [] : carinoso(n, nombres)
    if (corto.length) { out.push({ t: 'perro', perros: unicos([...corto, ...cercanos(n, todos, (x) => x.k).res]), parecido: s, a, b }); continue }
    const perro = real || VERBO.test(n) ? { res: [] } : cercanos(n, todos, (x) => x.k)
    const comun = perro.res.length && [...COMUNES].find((y) => y.length > 3 && distancia(n, y) < Math.min(...perro.res.map((x) => distancia(n, x.k))))
    if (comun) { out.push({ t: 'palabra', n: comun, a, b }); continue }                                 // "hloa jefe" is "hola" before Lola
    const clave = real ? { res: [] } : cercanos(n, [...CORREGIBLES, ...lugares], (x) => x, (l) => (l < 5 ? 0 : 1))
    clave.res = clave.res.filter((x) => distancia(n, x) < 3 && !otraVocal(n, x) && (/[wy]/.test(n) || !otraVocal(sonido(n), sonido(x)))).sort((x, y) => distancia(n, x) - distancia(n, y))           // "grypo" is "grupo" before "gripa"
    if (!real && !clave.res.length) clave.res = ['ayer', 'manana', 'casi', 'sera', 'creo'].filter((y) => distancia(n, y) < 2)
    if (perro.res.length && !(clave.res.length && clave.d < perro.d) && !(perro.d && (suena(n) || (c[i - 1]?.n === 'no' && distancia(n, 'iba') < 2)))) {
      out.push({ t: 'perro', perros: unicos(perro.res), parecido: perro.d ? s : undefined, a, b })
      if ((perro.d && clave.d === perro.d) || ['todo', 'solo', 'sin', 'menos', 'los', 'las', ...(c[i - 1]?.n === 'no' ? ['la', 'lo'] : [])].some((y) => distancia(n, y) <= perro.d)) out.push({ t: 'palabra', n: 'quiza', a: b, b })
    } else if (clave.res.length && ([SALIO, FALTO, MENOS, QUIZA].filter((l) => clave.res.some((y) => l.has(y))).length > 1 || [...COMUNES].some((y) => y.length > 4 && !clave.res.includes(y) && distancia(n, y, clave.d) <= clave.d))) out.push({ t: 'palabra', n: 'quiza', a, b })      // "falyó"
    else if (clave.res.length || (suena(n) && !(n.length < 4 && c[i - 1]?.n && s !== s.toLowerCase()))) out.push({ t: 'palabra', n: suena(n) === 'sin' ? 'quiza' : suena(n) ?? clave.res[0], a, b })              // "cin" may be "sin" or "con"
    else out.push({ t: 'palabra', n, nueva: true, real: real || VERBO.test(n), mayus: s !== s.toLowerCase(), a, b })
  }
  return out
}

// The dogs named in a text, also misspelt or by nickname; only when it is clear which one.
export const perrosEn = (texto, ctx) => [...new Set(palabras(texto, { paseos: [], ...ctx }, new Set())
  .filter((x) => x.t === 'perro' && x.perros.length === 1).map((x) => x.perros[0]))]

// Nicknames to learn: "rufi es Ruffo", "la gorda = Manchas", "a Toby le decimos mono", several in lines or with commas
// -> [{ apodo, perro }], or null when the message is anything else. A word of the attendance vocabulary is never a nickname.
const ES = /^(.+?)(?:\s+(?:es|se llama)\s+|\s*=\s*)(.+)$/iu
const LE_DICEN = /^(?:a\s+)?(.+?)\s+(?:(?:tambi[eé]n\s+)?(?:le|lo|la)\s+(?:digo|dicen|decimos|llamo|llaman|llamamos)|alias)\s+(.+)$/iu
const NO_APODO = /^(quien|cual|cuales|cuant.*|ultim[oa]|siguiente|proxim[oa]|culpable|favorit[oa]|problema|tema)$/
export function leerApodos(texto, ctx) {
  const perro = (t) => {
    const w = palabras(t, ctx, new Set()).filter((x) => !ARTICULO.test(x.n) && !/^perr/.test(x.n))
    return w.length === 1 && w[0].perros?.length === 1 ? w[0].perros[0] : null
  }
  const apodo = (t) => {
    const k = norm(t).replace(/^(el|la|los|las|mi) /, ''), w = k.split(' ')
    return k.length > 2 && k.length < 41 && w.length < 4 && !w.some((x) => CONOCIDAS.has(x) || NO_APODO.test(x) || /\d/.test(x)) ? k : null
  }
  const r = texto.split(/[\n;,.]+/).filter((t) => norm(t) && !/^((no|si|ah|ok|listo|perdon|hola|gracias|jefe|jefa) ?)+$/.test(norm(t))).map((t) => {
    const b = t.trim().match(LE_DICEN), a = !b && t.trim().match(ES)
    const x = { apodo: apodo(b?.[2] ?? a?.[1] ?? ''), perro: perro(b?.[1] ?? a?.[2] ?? '') }
    return x.apodo && x.perro && norm(x.perro) !== x.apodo ? x : null
  })
  return r.length && r.every(Boolean) ? r : null
}

// The words as events: dog, mark (si / no…), outing, day, separator, reason, other.
function eventos(texto, ctx) {
  const enNombre = new Set(ctx.paseos.flatMap((p) => norm(p.grupo).split(' ')).filter((w) => w.length > 2 && !/^\d/.test(w) && !GRUPO.has(w) && !SALIDA.has(w)))
  const lugares = new Set([...enNombre].filter((w) => !CONOCIDAS.has(w)))          // these name an outing anywhere; the everyday ones, only after "grupo"
  const w = palabras(horasDichas(ctx.hoy ? fechas(texto, ctx.hoy) : texto), ctx, lugares)
  const semana = ctx.hoy ? new Date(ctx.hoy).getUTCDay() : -1, salidas = new Set(ctx.paseos.map((q) => q.hora + q.grupo)).size
  const n = (i) => (w[i]?.t === 'palabra' ? w[i].n : '')
  const s = (i) => (w[i]?.t === 'simbolo' ? w[i].s : '')
  const dos = (i) => s(i) === ':' || s(i) === '='
  const out = []
  const frase = () => out.slice(out.findLastIndex((e) => e.t === 'punto' || e.t === '?') + 1)
  const inicio = () => frase().every((e) => ['nada', 'coma', 'dia'].includes(e.t))
  const empieza = () => { const u = out.findLast((e) => e.t !== 'nada' && e.t !== 'dia'); return !u || u.t === 'punto' || u.t === 'coma' }
  // The first word after i that is not an article ("menos los del grupo 2", "sin la Nala").
  const tras = (i) => w.slice(i + 1).find((y) => y.t !== 'palabra' || !['a', 'el', 'la', 'los', 'las', 'mi', 'de', 'del'].includes(y.n))
  // "hizo su paseo": the position of the last word, or 0
  const paseoHecho = (i) => { const k = i + (/^(su|sus|el|la|los|las|un|una)$/.test(n(i + 1)) ? 2 : 1); return HIZO.test(n(i)) && SALIDA.has(n(k)) && !numero(n(k + 1)) ? k : 0 }
  for (let i = 0; i < w.length; i++) {
    const x = w[i], p = x.n
    let j = i
    const pon = (t, mas) => { out.push({ t, a: x.a, b: w[j].b, n: p ?? '', ...mas }); i = j }
    if (x.t === 'perro') { pon('perro', { perros: x.perros, parecido: x.parecido }); continue }

    // The day: "hoy", "ayer", "el lunes", "mañana", "24/12" (see fechas). "Viaje hasta el lunes" is not about Monday.
    const d = SEMANA.indexOf(p), franja = FRANJA.test(p) && !/^buen/.test(n(i - 1)) && (/^(las?|esta|del|al|el)$/.test(n(i - 1)) || (dos(i + 1) && !w.some((y) => y.n === 'hoy')) || GRUPO.has(n(i - 1)) || (enNombre.has(p) && (SALIDA.has(n(i - 1)) || (p !== 'manana' && inicio()))))
    const dia = { '¤': 'hoy', '¶': 'ayer', '§': 'otro' }[x.s] ?? (p === 'hoy' || (d >= 0 && d === semana) ? 'hoy' : p === 'ayer' || (d >= 0 && d === (semana + 6) % 7) ? 'ayer'
      : (d >= 0 && semana >= 0) || (p === 'manana' && !franja) || /^(antier|anteayer)$/.test(p) || (p === 'hace' && /^dias?$/.test(n(i + 2)))
        || (p === 'semana' && (/^(pasada|entrante)$/.test(n(i + 1)) || /^(proxima|otra)$/.test(n(i - 1)))) ? 'otro' : null)
    if (dia) { pon([1, 2].some((k) => /^(hasta|desde|vuelven?|regresan?|llegan?)$/.test(n(i - k))) ? 'nada' : 'dia', { dia }); continue }

    if (x.t === 'simbolo') {
      const emoji = Object.keys(EMOJI).find((k) => EMOJI[k].test(x.s))
      if (emoji) pon(emoji, { emoji: true })
      else if (RARO.test(x.s)) pon(out.at(-1)?.t === 'perro' ? 'duda' : 'nada', { emoji: true })
      else if (x.s === '(' && ['perro', 'si', 'no', 'bien'].includes(out.at(-1)?.t)) {
        while (j < w.length - 1 && s(j) !== ')') j++
        const solo = j - i === 2 ? n(i + 1) : ''
        if (BIEN.has(solo) || SALIO.has(solo) || solo === 'no') { pon(solo === 'no' ? 'no' : 'si', { emoji: true }); continue }      // "Milo (ok)"
        if (/^[a-z]{1,2}$/.test(solo)) { pon('duda', { emoji: true }); continue }
        pon('par', { dentro: texto.slice(x.b, s(j) === ')' ? w[j].a : w[j].b).trim(), excusa: w.slice(i, j).some((y) => y.n === 'no' || EXCUSA.has(y.n) || FALTO.has(y.n)) })
      } else if (/[/|;]/.test(x.s) && (out.at(-1)?.t === 'perro' || w[i - 1]?.nueva) && (w[i + 1]?.t === 'perro' || w[i + 1]?.nueva)) pon(x.s === '/' ? 'y' : 'coma')      // "Nala/Ruffo/Toby"
      else if (/^[-–—]$/.test(x.s) && out.at(-1)?.t === 'perro' && (BIEN.has(n(i + 1)) || /^(no|salio|falto)$/.test(n(i + 1))) && w[i + 2]?.t !== 'palabra' && w[i + 2]?.t !== 'perro') pon('nada')      // "Nacho - si"
      else if (x.s !== '(' && x.s !== ')') pon(SIMBOLO[x.s] ?? 'punto', { linea: x.s === '\n' })
      continue
    }

    // Outings: "grupo 1", "g1", "primer grupo", "salida Usaquén", "las 8", "8am", "la mañana", "Tarde:".
    const tiempo = /^(en|por|a|desde|hasta)$/.test(n(i - 2)) || n(i - 1) === 'esta' || (franja && out.findLast((e) => e.t === 'coma')?.n === 'pero')
    const etiqueta = (v) => {
      const u = out.findLast((e) => e.t !== 'nada'), k = out.findLastIndex((e) => e.t === 'grupo')
      if (['y', 'coma'].includes(u?.t) && out[k]?.v && out.slice(k + 1).every((e) => e === u || e.t === 'nada') && (u.t === 'y' || w[j + 1]?.n === 'y')) { out.splice(k + 1); out[k].v = { varias: [out[k].v, v].flatMap((x) => x.varias ?? x) }; out[k].b = w[j].b; i = j; return }
      pon('grupo', { v, tiempo: tiempo && !v.texto, titulo: dos(j + 1) || [1, 2].some((k) => COMPLETO.has(n(j + k))) || (out.at(-1)?.t === 'perro' && w[j + 1]?.t === 'perro') || (empieza() && (!w[j + 1] || w[j + 1].t !== 'palabra' || GRUPO.has(p) || SALIDA.has(p) || !!numero(p) || h)) })
    }
    const pegado = p.match(/^(?:grupo|gpo|gr|g)(\d{1,2})$/), h = (n(i - 1) === 'las' && NUMERO[p] ? String(NUMERO[p]) : p).match(/^(\d{1,2})(?: (\d\d))?(am|pm)?$/)
    const cual = (k) => (numero(n(k)) ? String(numero(n(k))) : enNombre.has(n(k)) || (GRUPO.has(n(k - 1)) && (/^[a-e]$/.test(n(k)) || w[k]?.nueva)) ? n(k) : null)
    if (pegado) { etiqueta({ texto: pegado[1] }); continue }
    if (/^(grupos|salidas|paseos)$/.test(p) && !cual(i + 1)) { pon('nada'); continue }              // "todos los grupos"
    if (paseoHecho(i)) { j = paseoHecho(i); pon('si', { plural: PLURAL.test(p), singular: !PLURAL.test(p) }); continue }
    if (SALIDA.has(p) && CUMPLIDO.test(n(i + 1))) { j++; pon('si', { plural: true }); continue }
    if (p === 'se' && /^(realizo|hizo|cumplio)$/.test(n(i + 1)) && out.findLast((e) => e.t !== 'nada')?.t === 'grupo') { j++; pon('si', { plural: true }); continue }      // "la ruta sur se realizó"
    if (GRUPO.has(p) || (SALIDA.has(p) && cual(i + 1) && !/^perr/.test(n(i + 2)))) { const v = FRANJA.test(n(i + 1)) ? null : cual(i + 1); if (v) j++; etiqueta({ texto: v ?? '' }); continue }
    if (numero(p) && (GRUPO.has(n(i + 1)) || SALIDA.has(n(i + 1))) && !/s$/.test(n(i + 1))) { j++; etiqueta({ texto: String(numero(p)) }); continue }
    // The number alone, where only an outing fits: "los del 2", "el 3 completo", "1 sin Coco", and a line "2: Nala, Toby".
    if (numero(p) && !/^(perr|hora|am$|pm$)/.test(n(i + 1))) {
      const v = n(i + 1), estado = COMPLETO.has(v) || TODOS.has(v) || (/^(sin|menos|falto)$/.test(v) && tras(i + 1)?.t === 'perro'), linea = w.slice(i + 1, w.findIndex((y, k) => k > i && y.s === '\n') + 1 || undefined)
      const encabeza = (dos(i + 1) || /^[-–—).]$/.test(s(i + 1))) && (!i || s(i - 1) === '\n') && linea.filter((y) => y.t === 'perro').length > 1 && numero(p) <= salidas
      // "grupos 1, 2 y 3", "grupo 1 y 2"
      const otra = out.at(-2)?.t === 'grupo' && ((n(i - 1) === 'y' && !/^del?$/.test(v)) || (s(i - 1) === ',' && v === 'y' && numero(n(i + 2))))
      const enPunto = n(i - 1) === 'la' && ctx.paseos.some((q) => Number(q.hora.slice(0, 2)) % 12 === numero(p) % 12), dela = n(i - 1) === 'la' && (n(i - 2) === 'de' || estado)
      if (enPunto && dela && p !== '1') { pon('quiza'); continue }                                       // "el de la 2": the one at two or the second one?
      if (!enPunto && (otra || dela || /^(el|del|al)$/.test(n(i - 1)) || (estado && n(i - 1) !== 'las' && empieza()))) { etiqueta({ texto: String(numero(p)) }); continue }
      if (encabeza) { out.push({ t: 'punto', a: x.a, b: x.a, linea: true }); j++; pon('grupo', { v: { texto: String(numero(p)) }, titulo: true }); continue }
    }
    if (lugares.has(p)) { etiqueta({ texto: p }); continue }
    if (h && (h[2] || h[3] || /^[ap]m$/.test(n(i + 1)) || n(i - 1) === 'las' || (p === '1' && n(i - 1) === 'la'))) {
      const parte = n(i + 1) === 'de' && n(i + 2) === 'la' && /^(manana|tarde|noche)$/.test(n(i + 3)) ? (j += 3, n(i + 3) === 'manana' ? 'am' : 'pm') : ''
      const suf = h[3] ?? (parte || (/^[ap]m$/.test(n(i + 1)) ? n(++j) : ''))
      const hs = Number(h[1]) > 12 ? [Number(h[1])] : [Number(h[1]) % 12, (Number(h[1]) % 12) + 12].filter((y) => !suf || (suf === 'pm') === y >= 12)
      const horas = hs.map((y) => `${String(y).padStart(2, '0')}:${h[2] ?? '00'}`)
      if (ctx.paseos.some((q) => horas.includes(q.hora))) etiqueta({ horas }); else pon('nada')
      continue
    }
    if (p === 'x' && w[i + 1]?.t !== 'palabra' && out.at(-1)?.t === 'perro') { pon('duda', { emoji: true }); continue }
    if (franja) { if (out.findLast((e) => e.t !== 'nada')?.v?.horas) pon('nada'); else etiqueta({ franja: p.replace(/s$/, '') }); continue }

    // "no" with a typing mistake ("n salió", "mo salieron", "Nala np"): asks, or it would be read as a yes.
    if ((x.nueva && p.length < 4 && distancia(p, 'no') < 2) || (p === 'o' && (dos(i + 1) || w[i - 1]?.t === 'perro' || w[i + 1]?.t === 'perro' || [1, 2, 3].some((k) => SALIO.has(n(i + k)) || TRAS_NO.has(n(i + k)))))) { pon('quiza'); continue }
    if (DUDOSO.test(`${p} ${n(i + 1)}`)) { j++; pon('quiza'); continue }
    if (/^(no|nunca|jamas|tampoco|nop|nope)$/.test(p) || (p === 'ni' && SALIO.has(n(i + 1)))) {
      if (paseoHecho(i + 1)) { j = paseoHecho(i + 1); pon('no', { plural: PLURAL.test(n(i + 1)) }); continue }
      while (ENTRE_NO.has(n(j + 1)) && j < i + 5) j++
      const v = n(j + 1), sigue = n(j + 2), futuro = w.slice(i + 1, j + 2).some((y) => FUTURO.test(y.n ?? '')), verbo = SALIO.has(v) || TRAS_NO.has(v)
      if (/^(hubo|hay|tuve|tuvimos)$/.test(n(i + 1)) && /^(novedad|problema|inconveniente|contratiempo)/.test(n(i + 2))) { j = i + 2; pon('nada', { listo: true }) }
      else if (TODOS.has(n(i + 1))) pon('quiza')                                                     // "no todos salieron"
      else if (FALTO.has(v) && NINGUNO.has(sigue)) { j += 2; out.push({ t: 'si', a: x.a, b: w[j].b, n: '', plural: true }); pon('todos') }          // "no faltó nadie"
      else if (FALTO.has(v) || (verbo && ((MATIZ.has(sigue) && v !== 'conte' && !(sigue === 'hasta' && futuro)) || (/^fue/.test(v) && (w[j + 2]?.nueva || (/^(el|la|los|las|lo|un|una|que)$/.test(sigue) && w[j + 3]?.t !== 'perro'))) || (sigue === 'a' && /^\d/.test(n(j + 4)))))) { j++; pon('quiza') }   // "no faltó Mora"
      else if (/^(hubo|hay|hicimos|tuvimos)$/.test(v) && SALIDA.has(sigue)) { j += 2; pon('todos', { nadie: true }) }
      else if (/^(salimos|fuimos|paseamos|trabaje|trabajamos|trabajo)$/.test(v) && !(sigue === 'a' && w[j + 3])) { j++; pon('todos', { nadie: true }) }
      else if (NO_ESTABA.has(v) && (MATIZ.has(sigue) || EXCUSA.has(sigue) || QUIZA.has(sigue))) { j++; pon('quiza') }
      else if (NO_ESTABA.has(v)) { j++; pon('no', { razon: true, plural: PLURAL.test(v) }) }
      else if (/^sal(ga|iera)n?$/.test(v)) { j++; pon('quiza') }
      else if (verbo) { j++; pon('no', { plural: PLURAL.test(v), singular: !PLURAL.test(v), futuro }) }
      else if (w.slice(i + 1, j + 1).some((y) => /^(pud|pued|quis|quier|alcan|dej|va)/.test(y.n))) pon(w[j + 1]?.nueva || v === 'mas' ? 'quiza' : 'no', { futuro, singular: !w.slice(i + 1, j + 1).some((y) => /n$/.test(y.n)) })   // "no quiso caminar"
      else {
        j = i
        const y = w[i + 1]
        if (inicio() && s(i + 1) === ',') pon('nada')                                          // "No, Nala salió"
        else if (!y || y.t !== 'palabra' || p === 'tampoco' || PORQUE.has(y.n) || EXCUSA.has(y.n) || TODOS.has(y.n) || NINGUNO.has(y.n) || ['y', 'pero', 'hoy'].includes(y.n)) pon('no')
        else pon('otro', { niega: true })                                                      // "no hizo popó", "no sé si…"
      }
      continue
    }
    if (/^cancel/.test(p) && [i - 1, i + 1, i + 2].some((k) => SALIDA.has(n(k)))) { pon('todos', { nadie: true }); continue }
    const siguiente = w[i + (ARTICULO.test(n(i + 1)) ? 2 : 1)]?.t === 'perro'
    if (p === 'si' && siguiente && (/í/i.test(texto.slice(x.a, x.b)) ? out.at(-1)?.t !== 'perro' : ['coma', 'y'].includes(out.at(-1)?.t) && !inicio())) { pon('si', { singular: true }); continue }   // "no Motas, sí Rex"
    if (p === 'si' && /^s+i+$/i.test(texto.slice(x.a, x.b))) {                   // "if": "si Kaiser no sale me avisan", "avísame si salió Nala"
      const f = frase()
      if (((siguiente || n(i + 1) === 'no') && inicio()) || ((siguiente || SALIO.has(n(i + 1))) && f.some((e) => e.t === 'otro') && !f.some(nombre))) { pon('quiza'); continue }
    }
    if (BIEN.has(p)) {
      if (dos(i + 1) && out.at(-1)?.t !== 'perro') { pon('si', { plural: true }); continue }                               // "Sí: Rocky, Max"
      if (/^list[oa]s?$/.test(p) && w[i + 1]?.t === 'perro' && inicio()) { pon('si', { plural: true }); continue }
      if (p !== 'si' && inicio() && !/^presente/.test(p)) { pon('nada', { listo: true }); continue }                      // "Listo jefe, …"
      if (/^(esta|estan|estaba|estaban|quedo|quedaron)$/.test(n(i - 1))) { pon(out.at(-1)?.razon ? 'nada' : 'quiza'); continue }   // "ya estaba lista"
    }
    const puede = /^(pudo|pudieron|pudimos|pude|alcanzo|alcanzaron|alcance|alcanzamos|logro|logre|logramos)$/.test(p) ? i + (n(i + 1) === 'a' ? 2 : 1) : 0
    if (puede && /^(salir|sacar|pasear|ir|venir)$/.test(n(puede))) { j = puede; pon('si', { plural: PLURAL.test(p), singular: !PLURAL.test(p) }); continue }
    if (/^sali/.test(p) && SALIO.has(p) && (/^(se|les?)$/.test(n(i - 1)) || n(i - 2) === 'se' || n(i + 1) === 'mal')) { pon('quiza'); continue }  // "se me salió del collar"
    if (p === 'todo' && /^(bn|bien|ok|perfecto|excelente|normal|listo|en orden)$/.test(n(i + 1) === 'en' ? 'en ' + n(i + 2) : n(i + 1))) { j += n(i + 1) === 'en' ? 2 : 1; pon('nada', { listo: true, fin: true }); continue }
    if (/^(nada|era|sea)$/.test(p) && n(i + 1) === 'que') { pon('quiza'); continue }                                                      // "nada que sale"
    if ((p === 'hora' && n(i - 1) === 'que') || (/^(quien|cuant[oa]s?)$/.test(p) && inicio() && n(i + 1) !== 'no')) { pon('pregunta'); continue }
    if (/^eran?$/.test(p) && (w[i + 1]?.t === 'perro' || w[i + 1]?.nueva) && (n(i + 2) === 'no' || (s(i + 2) === ',' && n(i + 3) === 'no'))) { pon('quiza'); continue }
    if (PERSONA.has(p)) { pon(/^del?$/.test(n(i + 1)) && tras(i)?.t === 'perro' ? 'persona' : n(i - 1) === 'con' || n(i - 2) === 'con' ? 'otro' : 'nada'); continue }
    if (/^(vez|lugar)$/.test(p) && n(i - 1) === 'en' && n(i + 1) === 'de' && tras(i)?.t === 'perro') { pon('menos'); continue }   // "en vez de Nala salió Toby"
    if (/^(quedo|quedaron)$/.test(p)) {
      if (n(i + 1) === 'sin' || w.slice(i + 1, i + 6).some((y) => COMPLETO.has(y.n) || /^(list|pasead|entregad|hech|terminad)[oa]s?$/.test(y.n))) { pon('nada'); continue }
      const k = i + (n(i + 1) === 'hoy' ? 1 : 0), casa = n(k + 1) === 'en' && [2, 3].some((y) => /^(casa|apartamento|apto)$/.test(n(k + y)))
      if (n(i - 1) === 'se' && (casa || w[k + 1]?.t !== 'palabra')) { out.pop(); out.push({ t: 'no', a: w[i - 1].a, b: x.b, n: p, razon: true, plural: PLURAL.test(p), singular: !PLURAL.test(p) }); continue }
    }
    if (NINGUNO.has(p) && FALTO.has(n(i + 1))) { j++; out.push({ t: 'si', a: x.a, b: w[j].b, n: '', plural: true }); pon('todos'); continue }      // "nadie faltó"
    if (NINGUNO.has(p) && out.at(-1)?.razon) { pon('nada'); continue }                                                       // "no había nadie"
    if (/^(paseo|camino)$/.test(p) && /ó/i.test(texto.slice(x.a, x.b))) { pon('si', { singular: true }); continue }
    if (p === 'sin' && /^(salir|paseo|pasear)$/.test(n(i + 1)) && (w[i - 1]?.t === 'perro' || /^(qued|hoy$)/.test(n(i - 1)))) { j++; pon('no', { plural: /^quedaron$/.test(n(i - 1)) }); continue }
    if (p === 'sin' && w[i + 1]?.t === 'palabra' && tras(i)?.t !== 'perro' && !GRUPO.has(tras(i)?.n)  && n(i + 1) !== 'salir') { j++; pon(w[j].nueva && !/^(novedad|problema|inconveniente|falta|contratiempo|incidente|accidente|afan|ningun|demora|pelea|bozal|collar)/.test(n(j)) ? 'otro' : 'nada', { listo: /^(novedad|problema|inconveniente|falta)/.test(n(j)), fin: /^novedad/.test(n(j)) }); continue }   // "sin problema"
    if (MENOS.has(p)) {
      const y = tras(i), salida = y && (GRUPO.has(y.n) || SALIDA.has(y.n) || lugares.has(y.n) || /^(manana|tarde)$/.test(y.n) || (/^\d/.test(y.n) && n(w.indexOf(y) - 1) === 'las'))
      pon(y?.t === 'perro' || salida || (p !== 'sin' && !/^(mal|tiempo)$/.test(n(i + 1)) && n(i - 1) !== 'o' && frase().some((e) => e.t === 'todos')) ? 'menos' : 'nada'); continue
    }
    if (TODOS.has(p) || NINGUNO.has(p)) {
      let k = i + 1
      while (/^(l[oa]s|perr[oa]s|perrit[oa]s)$/.test(n(k))) k++
      const y = tras(k)
      if (/^del?$/.test(n(k)) && y?.t === 'palabra' && !y.nueva && !GRUPO.has(y.n) && !SALIDA.has(y.n) && !lugares.has(y.n) && !numero(y.n) && !/^(las|hoy|dia|siempre|lista)s?$/.test(y.n) && !(FRANJA.test(y.n) && /^(las?|del|el|esta|al)$/.test(n(w.indexOf(y) - 1)))) out.push({ t: 'quiza', a: x.a, b: x.b, n: '' })
    }
    if (COMPLETO.has(p) && out.findLast((e) => e.t !== 'nada')?.t === 'grupo') out.push({ t: 'si', a: x.a, b: x.b, n: '', plural: true })
    pon(['y', 'e', 'i', 'ni'].includes(p) ? 'y' : ['pero', 'aunque'].includes(p) ? 'coma'
      : NINGUNO.has(p) || TODOS.has(p) || COMPLETO.has(p) || /^(demas|resto)$/.test(p) || (/^otr[oa]s$/.test(p) && /^l[oa]s$/.test(n(i - 1))) || (p === 'todo' && GRUPO.has(n(i + 2))) ? 'todos'
      : FALTO.has(p) ? 'no' : /^fue/.test(p) && n(i - 1) === 'se' ? 'quiza' : SALIO.has(p) ? 'si'
      : BIEN.has(p) ? 'bien' : p === 'tambien' ? 'tambien' : /^recog(i|imos)$/.test(p) && w.slice(i).some((y) => ENTREGA.test(y.n ?? '')) ? 'nada' : QUIZA.has(p) ? 'quiza'
      : PORQUE.has(p) ? (/^(favor|fa|hoy|ahora|aca|aqui)$/.test(n(i + 1)) || (n(i + 1) === 'la' && /^(manana|tarde)$/.test(n(i + 2))) ? 'nada' : 'porque')
      : EXCUSA.has(p) ? 'excusa' : x.nueva ? 'otro' : 'nada', { nadie: NINGUNO.has(p) || undefined, suelto: /^(a|para|de|con)$/.test(n(i - 1)), retira: /^(mentiras?|perdon|equivoque|corrijo|digo)$/.test(p) && !/^(la|el|los|las|por|que)$/.test(n(i + 1)) && !/^(te|les?|se)$/.test(n(i - 1)), completo: COMPLETO.has(p), saludo: /^(hola|buen[oa]s|dias|tardes|noches|don|dona|senor|senora|jefe|jefa|gracias|sr|sra|doctora?)$/.test(n(i - 1)), resto: /^(demas|resto|otr[oa]s)$/.test(p), plural: PLURAL.test(p), singular: SALIO.has(p) && !PLURAL.test(p), real: x.real, mayus: x.mayus })
  }
  return out
}

export const ABIERTO = new Set(['programado', 'recibido', 'en_curso'])
const MARCA = new Set(['si', 'no', 'bien', 'tambien', 'menos', 'duda'])
const floja = (e) => e.t === 'bien' || e.t === 'tambien'                      // of the dog before it, never of the next
const nombre = (e) => e?.t === 'perro' || e?.t === 'todos'
const ARTICULO = /^(el|la|los|las|mi|un|una)$/
const INTRO = /^(?:[\s,:;=–—-]+|(?:ya que|es que|por ?que|porq|por|xq|pq|pk|xk|x q|x|pues|debido al?|que|q|y|motivo|raz[oó]n)(?![\p{L}\p{N}]))+/iu
// "no salió, perdón, me equivoqué": of the report, not of the dog.
const DISCULPA = /^(?:(?:perd[oó]n|disculp\p{L}*|(?:me )?(?:equivoqu[eé]|confund[ií])|corrijo|correcci[oó]n|mentira|error m[ií]o|qu[eé] pena)(?!\p{L})[\s,.;:–—-]*)+/iu

// Cuts a sentence into clauses with one mark each, so that every mark has its own dogs: "Nala ✅ Ruffo ✅ Mora ❌" -> 3,
// "todos menos Mora" -> 2, "grupo 2 luna kira no salió nala" -> 2. Marks with no dog between them stay together.
function clausulas(frase) {
  const out = [[]]
  let porque = false
  frase.forEach((e, i) => {
    let c = out.at(-1)
    const parte = frase.slice(i + 1, frase.findIndex((x, k) => k > i && x.t === 'coma') + 1 || undefined)
    if (e.t === 'coma') { porque = false; out.push(Object.assign([], { pero: /^(pero|aunque)$/.test(e.n) })); return }
    if (porque && e.t === 'y' && nombre(parte.find((x) => x.t !== 'nada')) && parte.some((x) => MARCA.has(x.t))) { porque = false; out.push([]); return }
    if (porque) { c.push({ ...e, t: 'otro', razon: true, citados: e.perros }); return }     // after "porque", all of it is the reason
    if (e.n === 'si' && e.t === 'bien' && c.length && c.every((x) => x.t === 'dia' || x.t === 'y')) { c.push({ ...e, t: 'si', singular: true }); return }      // "ayer no, hoy sí"
    if (floja(e) && !c.some((x) => nombre(x) || x.t === 'grupo')) { c.push({ ...e, t: 'nada' }); return }
    if (e.t === 'dos' && !c.some((x) => nombre(x) || MARCA.has(x.t) || ['grupo', 'quiza'].includes(x.t))) {   // "Buenas: …"; and a heading that is not understood asks: "no saacdos: Frida"
      if (c.some((x) => x.t === 'otro')) c.push({ ...e, t: 'quiza', titular: true }, e)
      out.push([])
      return
    }
    const marca = c.findLastIndex((x) => MARCA.has(x.t)), perro = c.findLastIndex(nombre)
    if (e.t === 'no' && c[marca]?.t === 'menos' && perro > marca) { c.push({ ...e, t: e.razon ? 'otro' : 'nada' }); return }                  // "todos menos Golfo ❌"
    if (e.t === 'porque' && (marca >= 0 || perro >= 0)) porque = true
    else if (MARCA.has(e.t) && perro < 0 && marca >= 0 && c[marca].t !== e.t && c.some((x) => x.t === 'grupo' && x.v) && nombre(parte.find((x) => x.t !== 'nada'))) out.push([])      // "terminé la ruta norte faltó Tobías"
    else if (e.t === 'menos' || (e.t === 'grupo' && (e.titulo || (c.some((x) => x.t === 'grupo' && x.v && x.v.texto !== '') && c.some((x) => MARCA.has(x.t) || nombre(x))))) || (nombre(e) && perro >= 0 && marca > perro && !(c[marca].t === 'si' && frase[i - 1].n === 'con'))) out.push([])
    else if (MARCA.has(e.t) && perro > marca) {
      // Of the dogs before it, unless they already have one or are under a heading; the number of the verb helps.
      const sigue = nombre(parte.find((x) => x.t !== 'nada'))
      const suya = marca < 0 && (e.emoji || (c.some((x) => x.titulo) ? e.plural && !sigue : !sigue || e.plural || floja(e) || c.filter(nombre).length < 2))
      const g = c.findLastIndex((x) => x.t === 'grupo' && x.v)
      if (g > perro && sigue && !e.emoji && !floja(e)) out.push(c.splice(g))                    // "Rita sur faltó Candy"
      else if (!suya) out.push((sigue && !floja(e)) || (e.emoji && c[marca]?.emoji) ? [] : c.splice(perro - (c[perro - 1]?.n === 'ni')))              // "❌Milo ✅Zeys"
      // "Simona jaló la correa y Milo no salió": the verb is only of the last one.
      else if (!e.plural && c.slice(c.slice(0, perro).findLastIndex(nombre) + 1, perro).some((x) => x.t === 'otro') && c.slice(0, perro).some(nombre) && c.slice(0, perro).findLast((x) => x.t !== 'nada')?.t === 'y' && !c.slice(perro).some((x) => x.t === 'y')) out.push(c.splice(perro))
    }
    out.at(-1).push(e)
  })
  return out.filter((c) => c.some((e) => e.t !== 'nada' && e.t !== 'y'))
}

// What the message says of each dog: { dichos: [{ perros | todos, pol: 'si' | 'no' | '?' | null, peso, etiqueta, motivo }], raros, titulo,
// senal, fuera: the other days it speaks of }. Only a clause whose every word is understood counts as said; an unexplained word
// next to a dog makes it "?".
function interpretar(texto, ctx) {
  const ev = eventos(texto, ctx)
  let frases = [[]]
  for (const e of ev) {
    if (e.t === '?') frases.pop()                                              // a question says nothing
    if (e.t === '?' || e.t === 'punto') { frases.push([]); frases.at(-1).linea = !!e.linea } else frases.at(-1).push(e)
  }
  frases = frases.filter((f) => !f.some((e) => e.t === 'pregunta'))
  const dichos = [], raros = [], fuera = new Set()
  const DUDA = { pol: '?', peso: 2 }
  let seccion = null       // what a heading says of the dogs under it: { pol, peso, vacia, grupos }
  let etiqueta = null, titulo = false, senal = false, anidado = false, dia = 'hoy'
  let mesa = []            // the dogs that a later mark or reason refers to
  const limpia = (a, b) => texto.slice(a, b).replace(INTRO, '').replace(DISCULPA, '').replace(/[\s,;:-]+$/, '').slice(0, 200)
  for (const f of frases) {
    let dir = null         // what a mark says of the dogs after it in this sentence
    let previa = 'si', posibles = []
    const deFrase = []
    if (f.linea) mesa = []
    else if (seccion?.entera) seccion = null
    if (f.linea && seccion && !f.some(nombre) && f.some((e) => e.t === 'quiza' || (e.t === 'otro' && (e.niega || !e.real)))) seccion = { ...seccion, ...DUDA }
    for (const c of clausulas(f)) {
      if (c.pero) dir = null
      const primero = c.findIndex(nombre), grupos = c.filter((e) => e.t === 'grupo'), g = grupos.findLast((e) => e.v) ?? grupos[0]
      let marcas = c.filter((e) => MARCA.has(e.t))
      if (marcas.some((e) => e.t !== 'tambien') && !(previa === 'si' && marcas.some((e) => e.t === 'no'))) marcas = marcas.filter((e) => e.t !== 'tambien')
      marcas = marcas.filter((e, i) => !i || !/^fue/.test(e.n))                  // "la que no salió fue Mora": it only links
      const dice = new Set(marcas.map((e) => (e.t === 'tambien' ? previa : { bien: 'si', menos: 'no', duda: '?' }[e.t] ?? e.t)))
      const excusa = c.some((e) => e.t === 'excusa' || e.excusa), quiza = c.some((e) => e.t === 'quiza'), dos = c.some((e) => e.t === 'dos')
      const claro = !c.some((e) => e.t === 'otro' && !e.razon)
      const senala = marcas.length === 1 && marcas[0].n === 'fue' && primero > c.indexOf(marcas[0]) && !c.some((e) => /^(hoy|solo|solamente|ayer)$/.test(e.n))   // "fue Rufus" (the one who did it)
      const titubea = marcas.some((e) => e.futuro && c.some((x) => x.t === 'otro' && !x.real && !x.saludo && x.a < e.a))
      const dicho = quiza || senala || titubea || dice.size > 1 ? { ...DUDA } : dice.size ? { pol: [...dice][0], peso: 3 } : null
      if (dicho?.pol === 'si' && primero > c.findIndex((e) => e.n === 'ni') && c.some((e) => e.n === 'ni')) dicho.pol = 'no'     // "ni Toby ni Nala salieron"
      // "No salió Toby, no Nala": the second "no" may say that it was not Nala.
      const pelada = marcas.length === 1 && marcas[0].t === 'no' && marcas[0].b - marcas[0].a === 2
      if (pelada && dicho.pol === 'no' && primero > c.indexOf(marcas[0]) && deFrase.some((d) => d.verbal && d.pol === 'no')) Object.assign(dicho, DUDA)
      if (dicho) { dicho.plural = [...marcas, ...c.filter((e) => e.t === 'quiza')].some((e) => e.plural); previa = dicho.pol; senal = true }
      if (excusa || c.some((e) => e.nadie || e.completo) || c.some((e) => e.t === 'todos' && !e.suelto)) senal = true

      // "Ayer se enfermó" is why, not a record of yesterday: a day counts only with a mark, a dog or as a heading.
      const cuando = c.some((e) => e.dia === 'hoy' && e.t === 'dia') ? 'hoy' : c.findLast((e) => e.t === 'dia')?.dia
      const afirma = marcas.length || (!excusa && claro)
      // What is said of another day is left out, but its dogs may be the ones of the next words: "Duque salió ayer, hoy no".
      const ajena = (otro) => {
        fuera.add(otro); senal = true
        mesa = c.filter((e) => e.t === 'perro').map((e) => ({ perros: e.perros, parecido: e.parecido, pol: null, peso: 0, etiqueta, motivo: '', limpio: true, ajeno: true }))
        dichos.push(...mesa); deFrase.push(...mesa)
      }
      if (cuando === 'otro' && !afirma) { if (primero >= 0) ajena('otro'); continue }            // "para el lunes no cuenten con Pancho"
      if (cuando && afirma && (primero >= 0 || dicho || !deFrase.length)) dia = cuando === 'ayer' && marcas.some((e) => e.futuro) ? 'otro' : cuando
      if (dia !== (ctx.dia ?? 'hoy') && (primero >= 0 || dicho)) { ajena(dia); continue }

      if (g) {
        etiqueta = g.v
        if (dir?.vacia) dir.grupos = true                                        // "No salieron: grupo 1 Mora, grupo 2 Toby"
        if (g.titulo) {
          titulo = true
          if (primero >= 0 || dos || dicho) senal = true
          if (!dir?.grupos) {
            // A group on its own line after "No salieron:" may belong to it or be the next list. It belongs if "Salieron:" had groups too.
            if (seccion?.pol === 'si' && seccion.vacia) anidado = true
            const dentro = seccion?.grupos || (seccion?.vacia && seccion.pol !== 'si')
            seccion = !dentro ? { pol: 'si', peso: 1 } : anidado ? { ...seccion, vacia: false, grupos: true } : { ...DUDA, grupos: true }
            dir = null
          }
        }
      }
      const corrige = ev.findLast((e) => e.retira && e.a < c[0].a)
      const suyos = c.filter(nombre).map((e) => ({ perros: e.perros, todos: e.t === 'todos', nadie: e.nadie, resto: e.resto, excusa, parecido: e.parecido, etiqueta, motivo: '' }))
      const iMarca = c.indexOf(marcas[0]), detras = primero >= 0 && iMarca > primero, menos = marcas[0]?.t === 'menos'
      const rige = dicho ?? dir ?? seccion
      const numeros = c.filter((e, i) => e.t === 'nada' && numero(e.n) && !/^(min|hora|am$|pm$|perr)/.test(c[i + 1]?.n)), cuantos = numero(numeros[0]?.n ?? '')
      // "Todos" speaks of dogs that are not named: it counts only if everything up to it is understood ("Grypo 1: todos", "caso todos").
      const antes = f.filter((e) => e.a < c[0].a), zona = [...(antes.some((e) => nombre(e) || MARCA.has(e.t)) ? [] : antes), ...c]
      const incierto = zona.some((e, i) => (e.t === 'otro' && !e.razon && !e.saludo && !(e.mayus && !i && zona[1]?.t === 'coma') && !(e.real && e.a < c[0].a && !antes.some((x) => x.t === 'dos')))
        || (e.t === 'nada' && /^\d/.test(e.n) && !/^(min|hora|am$|pm$|perr)/.test(zona[i + 1]?.n)))
      const { posible, sucio } = desconocidas(c, rige?.pol, iMarca)
      if (rige) raros.push(...posible); else posibles.push(...posible)
      if (menos) for (const d of dichos) if (d.todos && d.pol !== '?') Object.assign(d, d.incierto ? DUDA : { pol: 'si', peso: 3 }, { menos: true }, !suyos.length && !g && { excepto: dicho, frase: limpia(c[0].a, c.at(-1).b) })

      if (menos) c.forEach((e, i) => {                                             // "todos menos Nala y ola": a word where a name goes
        if (e.t === 'nada' && !numero(e.n) && !/^(ya|gracias|punto|eso)$/.test(e.n) && ['menos', 'y'].includes(c.slice(0, i).findLast((x) => !ARTICULO.test(x.n))?.t) && (!c[i + 1] || c[i + 1].t === 'y')) raros.push(texto.slice(e.a, e.b))
      })
      if (suyos.length) {
        const ni = c.some((e) => e.n === 'ni')
        const pelado = c.every((e) => e.t !== 'nada' || ADORNO.has(e.n) || ARTICULO.test(e.n) || /^\d/.test(e.n))      // "Salió Nala, Toby más tarde"
        const dudoso = sucio || (rige?.pol !== 'no' && (excusa || ni)) || (rige?.pol === 'si' && (c.some((e) => e.t === 'persona') || (!dicho && !pelado)))
        for (const d of suyos) Object.assign(d, { pol: null, peso: 0, blanda: rige?.blanda }, rige && { pol: rige.pol, peso: rige.peso }, rige && dudoso && DUDA, { limpio: !dudoso, detras, pelado: !c.slice(c.findLastIndex(nombre) + 1).some((e) => e.t !== 'y'), propia: !!g, menos: false, verbal: !!marcas.length && !pelada })
        for (const d of suyos) if (d.todos) Object.assign(d, { incierto, cuantos, entero: !incierto && !quiza && (!!g?.v || d.resto) }, incierto && d.pol === 'si' && DUDA)
        if (rige) rige.vacia = false
        if (detras) {                                                            // "Nala, Ruffo y Toby salieron"
          // "Nala y Ruffo muy bien, Toby no quiso": the last mark is only of Toby.
          const varios = dicho.plural || (!marcas.some((e) => e.singular) && c.some((e) => e.t === 'y' || e.t === 'dos'))
          mesa = deFrase.slice(deFrase.findLastIndex((d) => (d.pol && !d.blanda) || !d.limpio || !varios || !d.pelado) + 1)
          for (const d of mesa) Object.assign(d, { pol: suyos[0].pol, peso: suyos[0].peso })
          const causa = texto.slice(c[c.findLastIndex(nombre)].b, marcas[0].a).trim()                                              // "Simón está con diarrea entonces no lo saqué"
          if (dicho.pol === 'no' && /^(est|ten[ií]|tien|tuv|aman|anda|sigue|se (?!qued[oó]$)|vomi)/i.test(causa)) for (const d of suyos) d.motivo ||= causa.replace(/[\s,]*(?:y|e|entonces|as[ií] que|por eso|por lo que|pues)$/i, '').slice(0, 200)
          mesa.push(...suyos); raros.push(...posibles); posibles = []
        } else { mesa = suyos; if (dicho) dir = { ...dicho, grupos: c.indexOf(g) > iMarca } }
        const u = c.findLastIndex(nombre)
        if (c.slice(u).some((e) => e.t === 'otro' || e.t === 'excusa')) for (const d of suyos) d.cola = [c[u].b, c.at(-1).b]
        // "Salió Lucas. No, mentira, salió Milo": Lucas is no longer sure.
        if (corrige && !c.some((e) => e.t === 'tambien')) {
          for (const d of dichos) if (d.en < corrige.a && [d.pol, '?'].includes(suyos[0].pol) && !suyos.some((x) => x.todos || x.perros.some((p) => d.perros?.includes(p)))) Object.assign(d, DUDA)
        }
        for (const d of suyos) d.en = c[0].a
        dichos.push(...suyos); deFrase.push(...suyos)
      } else if (corrige && !g && (quiza || c.some((e) => e.niega))) { for (const d of mesa) Object.assign(d, DUDA)      // "Reina salió, perdón, no saloó"
      } else if (menos && !g) { dicho.vacia = true; dir = dicho                   // "todos menos uno, Toby"
      } else if (dicho && g && !g.tiempo && !quiza) {
        // A whole outing: "ya salió el grupo 2". If dogs follow, it was their heading. Nobody of it, or only some: it asks.
        dir = { ...dicho, vacia: true, entera: true }
        const dudas = !claro || (incierto && !numeros.length) || numeros.length > 1
        mesa = [{ todos: true, ...dicho, ...(dudas && DUDA), cuantos, entero: true, etiqueta, motivo: '', cabeza: dir }]; dichos.push(...mesa); deFrase.push(...mesa)
      } else if (g?.v && !dicho && (f.some((e) => e.listo) || (dos && c.some((e) => numero(e.n))) || (!g.tiempo && !ev.some(nombre)))) {   // "listo el grupo 2", "Norte: 4 de 4", "los del 3 ya están en la casa"
        dichos.push({ todos: true, ...DUDA, etiqueta, motivo: '' }); senal = true
      } else if (marcas.length && !dos && (deFrase.length ? mesa.length : mesa.length === 1 && !dicho.plural)) {
        // "Nala, Ruffo y Toby, salieron"; "Toby está cojeando, no lo saqué"; "Nala no estaba bien, pero salió".
        const solo = mesa.length === 1 && dicho.pol === 'no'
        for (const d of mesa) {
          d.detras = true
          d.ajeno = false
          if (d.pol === dicho.pol && d.pol === 'no' && c.some((e) => /^cancel/.test(e.n))) d.motivo ||= limpia(c[0].a, c.at(-1).b)
          if (d.pol === dicho.pol) continue
          if (c.pero && dicho.peso === 3 && d.pol !== 'si' && d.pol !== 'no' && (mesa.length === 1 || dicho.plural)) { Object.assign(d, { pol: dicho.pol, peso: 3 }); continue }
          Object.assign(d, (d.pol === null && d.limpio) || (solo && d.peso !== 1 && d.pol !== 'si') ? { pol: dicho.pol, peso: dicho.peso } : DUDA)
          if (d.pol === 'no' && d.cola) d.motivo = limpia(d.cola[0], d.cola[1])
        }
      } else if (dicho && dicho.pol === 'no' && (excusa || c.some((e) => e.t === 'porque')) && !dos) {   // "no salieron por la lluvia"
        dichos.push({ todos: true, nadie: true, ...DUDA, etiqueta, motivo: '' }); mesa = [dichos.at(-1)]
      } else if (dicho && (dos || (claro && (marcas.length || !deFrase.length)))) dir = { ...dicho, vacia: true, blanda: c.some((e) => e.titular) }
      if (dir && dicho && dos) { dir.plural = true; titulo = true }               // "Faltó: …"
      motivos(c, suyos, marcas, detras, posible)
      for (const e of c) for (const perro of e.citados ?? []) dichos.push({ perros: [perro], pol: '?', peso: 0, etiqueta: null, motivo: '' })
    }
    if (deFrase.length > 1) raros.push(...posibles)
    if (dir) seccion = dir.vacia || dir.plural ? dir : null

    // Why a dog did not go out: the words after it, in parentheses, or after "porque" (then, of all the dogs before it).
    function motivos(c, suyos, marcas, detras, posible) {
      const pone = (d, a, b) => { if (d.pol !== 'si') { d.desde ??= a; d.motivo = limpia(d.desde, b) } }
      const fin = c.at(-1).b, par = c.find((e) => e.t === 'par'), porque = c.find((e) => e.t === 'porque'), razon = marcas.find((e) => e.razon)
      if (par) { for (const d of suyos) if (d.pol !== 'si') d.motivo ||= par.dentro.slice(0, 200); return }
      if (razon) { for (const d of suyos.length ? suyos : mesa) pone(d, razon.a, detras || !suyos.length ? fin : razon.b); return }
      if (porque) { for (const d of deFrase.length ? deFrase : mesa) if (!d.motivo) pone(d, porque.b, fin); return }
      const u = c.findLastIndex((e) => nombre(e) || MARCA.has(e.t) || ['grupo', 'dos'].includes(e.t))
      const resto = c.slice(u + 1 + (c[u + 1]?.dia === 'hoy')), nuevas = resto.filter((e) => e.t === 'otro').length
      if (!nuevas && !resto.some((e) => e.t === 'excusa' || (e.t === 'quiza' && !suyos.length))) return
      if (posible.length && resto[0].t === 'y') return                                                   // "todos menos Nala y Pepa"
      // One unknown word alone in a list ("No salieron: Mora, Pepe") is more likely a name than a reason.
      if (!suyos.length && !marcas.length && nuevas === 1 && resto.length === 1 && (!resto[0].real || resto[0].mayus) && !mesa.some((d) => d.desde || d.detras)) return
      for (const d of mesa) if (d.pol === 'no') pone(d, resto[0].a, fin)
    }

    // Unknown words: where a dog's name would go they may be one ("Nala, Pepe y la gorda"); after a "no", the reason; before the
    // mark, small talk; anywhere else, something not understood.
    function desconocidas(c, pol, iMarca) {
      const posible = []
      let sucio = false
      const perros = c.filter(nombre).length, lista = perros > 1 && !c.some((e) => e.t === 'y')
      for (let i = 0; i < c.length; i++) {
        if (c[i].razon) { sucio ||= iMarca < 0 && pol !== 'no'; break }
        if (c[i].t !== 'otro') continue
        let k = i
        while (['otro', 'nada'].includes(c[k + 1]?.t) && !c[k + 1].razon) k++
        const pal = c.slice(i, k + 1).filter((e) => e.t === 'otro'), antes = c.slice(0, i)
        const tras = antes.some(nombre), y = antes.findLast((e) => e.t !== 'nada')?.t === 'y', detras = iMarca >= 0 && c.slice(0, iMarca).some(nombre)
        const sigue = nombre(c[k + 1]) || (c[k + 1]?.t === 'y' && nombre(c[k + 2]))
        const cabe = pal.length < 3 && !pal.some((e) => e.niega || VERBO.test(e.n)), entre = i > iMarca && iMarca >= 0 && !tras
        const texto1 = texto.slice(pal[0].a, pal.at(-1).b)
        if (nombre(c[i + 1]) && c[i].b - c[i].a < 4 && !c[i].mayus) sucio = true
        else if (pol === 'no' && tras && !y && (!detras || i > iMarca)) { /* the reason */ }
        else if (!perros) {                                                      // "Salió Rambo el de doña Marta"
          const solo = c.slice(i, k + 1).findIndex((e) => e.t !== 'otro'), suelta = c.every((e) => e.t !== 'nada' || ARTICULO.test(e.n))
          if (cabe && (!pal[0].real || (pal[0].mayus && i)) && (suelta || (iMarca >= 0 && i > iMarca)) && ((iMarca > i && !c[iMarca].razon) || !mesa.some((d) => d.detras && d.pol === 'no'))) posible.push(solo > 0 ? texto.slice(pal[0].a, c[i + solo - 1].b) : texto1)
        } else if (cabe && (!(detras && i > iMarca) || (y && c.slice(k + 1).some((e) => MARCA.has(e.t) && !e.razon))) && !(sigue && iMarca < 0 && pal.some((e) => e.real && !e.mayus)) && (sigue ? !/^(a|con|de)$/.test(c[k].n) : y || (lista && tras))) posible.push(texto1)
        else if (pol === 'no' && perros === 1 && !entre && (tras || !pal.some((e) => e.niega))) { /* "avisaron que Canela no va" */ }
        else if (!(i < iMarca && !detras && !pal.some((e) => e.niega || e.real || VERBO.test(e.n)))) sucio = true
        i = k
      }
      return { posible, sucio }
    }
  }
  for (const d of dichos) if (d.excepto?.vacia) { Object.assign(d, DUDA); raros.push(d.frase) }           // "todos menos 2"
  if (dichos.some((d) => d.resto && d.pol === 'si')) {                                                   // "Candy enferma, los demás salieron"
    for (const d of dichos) if (d.excusa && d.perros && d.pol !== 'si' && d.pol !== 'no') Object.assign(d, { pol: 'no', peso: 3 }, d.cola && { motivo: limpia(d.cola[0], d.cola[1]) })
  }
  if (raros.length) for (const d of dichos) if (d.todos && d.pol === 'si') Object.assign(d, DUDA)         // "todos menos Nala y Loña"
  const firmes = dichos.filter((d) => (!d.cabeza || d.cabeza.vacia) && !d.ajeno), perros = firmes.filter((d) => !d.todos)
  senal ||= perros.length > 1 || (perros.length > 0 && (!ev.some((e) => e.t === 'otro') || ev.some((e) => e.t === 'dia')))
  const fin = !dichos.length && frases.some((f) => f.some((e) => e.fin))                                  // "todo listo jefe": as "ya terminamos"
  return { dichos: firmes, raros: [...new Set(raros)], titulo, senal: senal || fin, nombrados: perros.flatMap((d) => d.perros), fuera: [...fuera], suelto: fin || frases.some((f) => f.some((e) => (e.t === 'si' || e.t === 'no') && !f.some((x) => x.t === 'quiza'))) }
}

// -> { si: [walk], no: [{ paseo, motivo }], dudas: [{ paseo, motivo }], raros: [text], varios: [{ perros, pol, paseos }], sinPaseo: [dog],
//      titulo, fuera: [other days it speaks of: 'hoy' | 'ayer' | 'otro'] } or null when the message does not speak about attendance.
// ctx = { paseos: [{ id, perro, grupo, hora, estado }] (the sender's walks of the day read), perros: [every dog of the business],
//         apodos: [{ apodo, perro }], hoy: 'YYYY-MM-DD' the message was written, dia: the day read, 'hoy' (default) or 'ayer' };
// hora: walks after it are not due yet ("todos" does not reach them).
export function leerAsistencia(texto, ctx, hora = '23:59') {
  const { dichos, raros, titulo, senal, nombrados: vistos, fuera, suelto } = interpretar(texto, ctx)
  // Small talk that names a dog ("Lolo no ha llegado") asks only while its walk is due and nobody has marked it.
  const pendiente = ctx.paseos.some((p) => vistos.includes(p.perro) && ABIERTO.has(p.estado) && p.hora <= hora)
  if (!(senal && (dichos.length || raros.length || fuera.length || suelto)) && !pendiente) return null
  const salidas = [...new Map(ctx.paseos.map((p) => [p.hora + p.grupo, p])).values()].sort((a, b) => a.hora.localeCompare(b.hora))
  const enSalida = (v) => {
    if (!v) return () => true
    if (v.varias) return (p) => v.varias.some((x) => enSalida(x)(p))
    const llamada = salidas.filter((p) => ` ${norm(p.grupo)} `.includes(` ${v.texto || v.franja || '-'} `) || norm(p.grupo) === 'g' + v.texto)
    let s = llamada.length ? llamada : salidas.filter((p) => v.horas?.includes(p.hora) || (v.franja && p.hora >= HORAS[v.franja][0] && p.hora < HORAS[v.franja][1]))
    // "grupo 2" when no outing is called that: the second of the day. "El grupo", when there is only one: that one.
    if (!s.length && v.texto > 0 && new Set(salidas.map((p) => p.hora)).size === salidas.length) s = salidas.slice(v.texto - 1, v.texto)
    if (v.texto === '') s = salidas.length === 1 ? salidas : []
    return (p) => s.some((q) => q.hora === p.hora && q.grupo === p.grupo)
  }
  const visto = new Map(), sinPaseo = new Set(), varios = []
  for (const d of dichos.filter((x) => !x.todos)) {
    let ps = ctx.paseos.filter((p) => d.perros.includes(p.perro))
    for (const cabe of [enSalida(d.etiqueta), (p) => p.hora <= hora, (p) => ABIERTO.has(p.estado)]) if (ps.length > 1 && ps.some(cabe)) ps = ps.filter(cabe)
    if (!ps.length) { if (d.peso) for (const x of d.perros) sinPaseo.add(x) }
    else if (ps.length > 1) varios.push({ texto: d.parecido, perros: d.perros, pol: d.pol, paseos: ps })
    else if (!visto.has(ps[0].id) || visto.get(ps[0].id).peso <= d.peso) visto.set(ps[0].id, { ...d, paseo: ps[0] })
  }
  const nombrados = new Set(visto.keys())
  for (const d of dichos.filter((x) => x.todos)) {
    if (nombrados.size && ((d.nadie && !d.entero) || (!d.pol && !d.nadie))) continue                          // "No salieron: ninguno", "Nala y Ruffo, todos juiciosos"
    let ps = ctx.paseos.filter(enSalida(d.etiqueta))
    if (!ps.length) raros.push(`grupo ${(d.etiqueta?.varias ?? [d.etiqueta]).map((v) => v?.texto ?? '').join(' y ')}`.trim())
    if (!d.resto && !d.propia && !d.menos && d.pol === 'si') {                    // "Nala, Ruffo y Toby. Todos salieron": those three
      const listados = ps.map((p) => visto.get(p.id)).filter((x) => x && nombrados.has(x.paseo.id) && (x.pol === 'si' || (x.pol === null && x.limpio)))
      for (const x of listados) x.pol = 'si'
      if (listados.length) continue
    }
    if (d.resto && nombrados.size) ps = ps.filter((p) => ctx.paseos.some((q) => nombrados.has(q.id) && q.hora === p.hora && q.grupo === p.grupo))
    // Everybody of an outing, or nobody: recorded when the outing is named and the number, if there is one, is right ("salieron los 4 del sur",
    // "los otros dos").
    const pol = d.pol === '?' || (d.cuantos && d.cuantos !== ps.filter((p) => !d.resto || !nombrados.has(p.id)).length) || (d.resto && !nombrados.size) ? '?' : d.pol === 'si' && !d.nadie ? 'si' : d.entero && (d.nadie || d.pol === 'no') ? 'no' : '?'
    if (d.propia && !d.resto && !d.menos && pol === 'si') for (const p of ps) if (visto.get(p.id)?.pol === null) visto.get(p.id).pol = 'si'
    for (const p of ps) if (ABIERTO.has(p.estado) && (p.hora <= hora || pol === 'no') && !nombrados.has(p.id) && !varios.some((v) => v.paseos.includes(p))) visto.set(p.id, { ...d, pol, paseo: p })
  }
  const de = (...pols) => [...visto.values()].filter((d) => pols.includes(d.pol)).map((d) => ({ paseo: d.paseo, motivo: d.motivo, parecido: d.parecido }))
  // A dog that is only named ("Toby está feliz") is not asked again once it is marked; nor before its hour, if the message says nothing of any other.
  const dice = dichos.some((d) => d.pol)
  for (const [id, { pol, paseo }] of visto) if (((!senal || !pol) && !ABIERTO.has(paseo.estado)) || (!dice && paseo.hora > hora)) visto.delete(id)
  if (nombrados.size && !dice && ![visto.size, raros.length, varios.length, sinPaseo.size, fuera.length].some(Boolean)) return null
  return { si: de('si'), no: de('no'), dudas: de('?', null), raros, varios, sinPaseo: [...sinPaseo], titulo, fuera }
}
