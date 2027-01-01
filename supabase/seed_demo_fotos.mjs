// A photo for every dog, a drawing for most people and for each product, and a logo for the demo businesses on STAGING (never production: loadConfig
// refuses it). seed_demo_lleno.mjs runs it at the end; alone it needs no password. Who already has a photo keeps it.
// The dogs come from Pexels (https://www.pexels.com/license/: free to use, no attribution needed) and are not in the
// repository: https://www.pexels.com/photo/<number>/. The people are never real faces: drawings of "Notionists", by Zoish
// (CC0), which DiceBear makes from a number; no name is sent. Everything goes in as the app does it, through the photo
// Worker: the dogs and the logo as the owner of each business, and each person with its own session (TASK-059).
//
//   FOTOS_URL='https://…' node supabase/seed_demo_fotos.mjs     (the staging photo Worker)
import { setTimeout as espera } from 'node:timers/promises'
import { createClient } from '@supabase/supabase-js'
import { chromium } from 'playwright'
import { loadConfig } from '../tests/security/_env.mjs'
import { inspectJpeg } from '../worker/src/index.js'

// Number of the dog (its id) : number of the picture, of its breed.
const FOTOS = {
  // Rocky, Luna, Max, Kira, Toby, Nala, Bruno, Mía, Zeus, Lola
  1: 13097522, 2: 5397646, 3: 18106142, 4: 21139242, 5: 1407167, 6: 37293674, 7: 7349930, 8: 3361739, 9: 10727503, 10: 34313161,
  // Thor, Canela, Simón, Maya, Oreo, Coco, Bella, Pancho, Milo, Sasha
  11: 19892502, 12: 3148115, 13: 3523317, 14: 3610168, 15: 7788868, 16: 36563948, 17: 16361050, 18: 15704645, 19: 11038420, 20: 19774830,
  // Nina, Bimba, Duque, Frida, Simba, Pepa, Trufa, Balto, Mostaza, Kiwi
  101: 2257066, 102: 30810888, 103: 12868871, 104: 7678417, 105: 4206711, 106: 20504094, 107: 10123146, 108: 9542711, 109: 3813055, 110: 29025331,
  // Lupe, Greta, Rufo, Olivia, Mora, Tango, Uva, Apolo, Chispa, Dante
  111: 15971943, 112: 23953081, 113: 5109225, 114: 17753990, 115: 34660109, 116: 5765633, 117: 5906623, 118: 101634, 119: 29126615, 120: 7483192,
  // Lila, Marley, Perla, Tito, Arequipe, Panela, Sol, Algodón, Blanca, Cacao
  121: 9428551, 122: 36206773, 123: 5922637, 124: 11654753, 125: 30935680, 126: 9863520, 127: 54386, 128: 17589408, 129: 8889354, 130: 15147700,
  // Frodo, Moka, Nico, Bono, Candela, Duna, Zoe
  131: 8480410, 132: 38102068, 133: 18864041, 134: 5324814, 135: 38052469, 136: 14653221, 137: 6544844,
  // Pacho, Niebla, Canelo, Perlita: the pictures of Marley, Blanca, Sol and Zoe, which are of other businesses
  138: 36206773, 139: 8889354, 140: 54386, 141: 6544844,
}
// Number of the person (its id) : number of the drawing. Who is not here stays with the letter: the photo is optional.
const PERSONAS = {
  // Patitas del Norte
  1: 74, 4: 39, 5: 99, 10: 84, 11: 20, 13: 37, 14: 33, 15: 94, 101: 91, 102: 61, 103: 23, 104: 63, 105: 79, 106: 97, 108: 10, 109: 65, 111: 27, 112: 112, 113: 87,
  // Huellitas del Sur
  2: 45, 6: 5, 7: 52, 16: 35, 17: 69, 18: 68, 19: 15, 21: 81, 117: 50, 118: 53, 125: 17, 126: 64, 127: 93,
  // Cola Feliz Centro, Camilo Paseos
  3: 88, 8: 55, 22: 44, 23: 13, 24: 42, 25: 48, 119: 51, 130: 34, 9: 89, 26: 38, 27: 59, 28: 49, 29: 19, 114: 67,
  // Guau Spa y Guardería, Manuela Paseos
  120: 111, 121: 28, 122: 58, 133: 3, 134: 16, 136: 9, 137: 85, 123: 71, 138: 22, 140: 18,
}
const FONDOS = ['ffd5dc', 'c0aede', 'b6e3f4', 'ffdfbf', 'd1f0d1']
// Number of the business : its logo, drawn here. Manuela Paseos and Huellas Nuevas have none.
const huella = (x, y, s, giro = 0) => `<g transform="translate(${x} ${y}) rotate(${giro}) scale(${s})"><path d="M0 8c-16 0-34 20-34 36 0 12 10 16 18 16 7 0 10-3 16-3s9 3 16 3c8 0 18-4 18-16C34 28 16 8 0 8z"/><ellipse cx="-37" cy="4" rx="10" ry="14" transform="rotate(-25 -37 4)"/><ellipse cx="-14" cy="-20" rx="11" ry="16"/><ellipse cx="14" cy="-20" rx="11" ry="16"/><ellipse cx="37" cy="4" rx="10" ry="14" transform="rotate(25 37 4)"/></g>`
const LOGOS = {
  1: ['#1d4e89', `<path d="M128 26l15 34-15-8-15 8z"/>${huella(128, 136, 1.5)}`],
  2: ['#2f7d4f', huella(82, 166, 1.05, -18) + huella(176, 92, 1.05, 18)],
  3: ['#e0662b', `<path d="M128 222C40 166 26 120 40 84c14-34 62-38 88-4 26-34 74-30 88 4 14 36 0 82-88 138z"/><g fill="#e0662b">${huella(128, 128, 1.05)}</g>`],
  4: ['#0f766e', `${huella(128, 150, 1.35)}<path d="M128 92C128 40 196 30 204 66s-44 34-36 4" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round"/>`],
  104: ['#a23b72', `<path d="M128 40c24 0 44 10 44 34v24H84V74c0-24 20-34 44-34z" opacity=".35"/><path d="M58 92h140l14 120H44z"/><g fill="#a23b72">${huella(128, 142, 1.05)}</g>`],
  101: ['#8b5fbf', `${huella(112, 148, 1.35)}<g fill="none" stroke="#fff" stroke-width="8"><circle cx="196" cy="86" r="22"/><circle cx="160" cy="44" r="13"/><circle cx="214" cy="36" r="9"/></g>`],
}
// The products, drawn here on 640 × 480 (TASK-060): the first word that its name has says which one.
const hueso = (x, y, s, giro, c = '#d99a4e') => `<g transform="translate(${x} ${y}) rotate(${giro}) scale(${s})" fill="${c}"><rect x="-46" y="-15" width="92" height="30" rx="12"/><circle cx="-50" cy="-16" r="19"/><circle cx="-50" cy="16" r="19"/><circle cx="50" cy="-16" r="19"/><circle cx="50" cy="16" r="19"/></g>`
const saco = (c, franja) => `<path d="M214 92h212l16 300c0 14-10 24-24 24H222c-14 0-24-10-24-24z" fill="${c}"/><path d="M206 92l14-28 20 16 20-16 20 16 20-16 20 16 20-16 20 16 20-16 20 16 20-16 14 28z" fill="${franja}"/><rect x="205" y="196" width="230" height="130" fill="#fff"/><g fill="${c}">${huella(320, 246, 1.3)}</g><path d="M214 92l-16 300c0 14 10 24 24 24h22L232 92z" opacity=".15"/>`
const frasco = (c, tapa) => `<rect x="290" y="64" width="60" height="26" rx="6" fill="${tapa}"/><rect x="302" y="88" width="36" height="36" fill="${tapa}"/><path d="M262 124h116c26 0 40 18 40 44v212c0 20-14 36-34 36H256c-20 0-34-16-34-36V168c0-26 14-44 40-44z" fill="${c}"/><rect x="222" y="206" width="196" height="130" fill="#fff"/><g fill="${c}">${huella(320, 254, 1.2)}</g>`
const cama = (c, dentro) => `<ellipse cx="320" cy="316" rx="240" ry="100" fill="${c}"/><ellipse cx="320" cy="286" rx="176" ry="58" fill="${dentro}"/><path d="M96 276c40-96 408-96 448 0-60-52-388-52-448 0z" fill="${c}"/>${hueso(330, 290, 0.7, -12, '#fff')}`
const PRODUCTOS = [ // word of the name, background, drawing
  ['renal', '#dbe9f4', saco('#3b6ea5', '#274b73')], ['cachorro', '#fbe3cf', saco('#e0813a', '#a9561d')], ['concentrado', '#dff0e0', saco('#3f8f5b', '#28623d')],
  ['shampoo de avena', '#efe6f7', frasco('#8b5fbf', '#5f3d8a')], ['shampoo', '#d9f0ee', frasco('#17857b', '#0d5a53')],
  ['galletas de pollo', '#f8e2d0', hueso(250, 190, 1.25, -24) + hueso(400, 230, 1.25, 30, '#c78340') + hueso(300, 330, 1.25, 6, '#e0a860')], ['galletas', '#f4ead2', hueso(240, 200, 1.15, 20, '#cfa76a') + hueso(390, 190, 1.15, -18, '#b98d4f') + hueso(320, 290, 1.15, 4, '#dcb87f') + hueso(220, 360, 1.15, -10, '#c79d5f') + hueso(430, 370, 1.15, 16, '#cfa76a')],
  ['salmón', '#d8ecf3', [150, 222, 294, 366, 438].map((x, i) => `<path d="M${x} ${116 + (i % 2) * 20}c22-16 42 12 56 2v230c-16 16-38-12-56 2z" fill="${i % 2 ? '#ef8e74' : '#e5745a'}"/><path d="M${x + 10} ${170 + (i % 2) * 20}l36 16M${x + 10} ${230 + (i % 2) * 20}l36 16M${x + 10} ${290 + (i % 2) * 20}l36 16" stroke="#fff" stroke-width="5" opacity=".55"/>`).join('')],
  ['arnés', '#fde2e0', '<g fill="none" stroke="#c8443a" stroke-width="40" stroke-linejoin="round"><path d="M320 96c96 0 130 60 130 130s-60 160-130 160-130-90-130-160 34-130 130-130z"/><path d="M196 236h248M320 236v150"/></g><g fill="#3a3a3a"><rect x="296" y="76" width="48" height="36" rx="8"/><rect x="164" y="214" width="44" height="44" rx="8"/><rect x="432" y="214" width="44" height="44" rx="8"/></g><circle cx="320" cy="60" r="20" fill="none" stroke="#8a8f96" stroke-width="10"/>'],
  ['correa', '#dff3e6', '<path d="M150 120c90-60 190 20 150 110s-120 120-30 150 250-20 210-130" fill="none" stroke="#1f9d61" stroke-width="26" stroke-linecap="round"/><path d="M150 120c90-60 190 20 150 110s-120 120-30 150 250-20 210-130" fill="none" stroke="#fff" stroke-width="5" stroke-dasharray="18 14"/><circle cx="142" cy="128" r="44" fill="none" stroke="#1f9d61" stroke-width="22"/><path d="M478 246v-46" stroke="#8a8f96" stroke-width="16"/><circle cx="478" cy="172" r="26" fill="none" stroke="#8a8f96" stroke-width="12"/>'],
  ['cama grande', '#e4e3f5', cama('#5a57a6', '#f4f1ff')], ['cama', '#f3e3da', cama('#a0694b', '#fff3e8')],
  ['pelota', '#fdf0c8', '<circle cx="320" cy="240" r="140" fill="#e4572e"/><path d="M196 176c70 50 178 50 248 0M196 304c70-50 178-50 248 0" fill="none" stroke="#fff" stroke-width="16"/><path d="M320 380a140 140 0 0 1-98-240 140 140 0 0 0 176 222 140 140 0 0 1-78 18z" opacity=".14"/>'],
  ['plato', '#e6eef2', '<path d="M150 250h340l44 120c4 14-6 26-20 26H126c-14 0-24-12-20-26z" fill="#8d99a6"/><ellipse cx="320" cy="250" rx="170" ry="52" fill="#c5ced6"/><ellipse cx="320" cy="254" rx="136" ry="36" fill="#7a4a2b"/><g fill="#a8683d"><circle cx="270" cy="250" r="14"/><circle cx="310" cy="262" r="14"/><circle cx="350" cy="246" r="14"/><circle cx="386" cy="260" r="14"/><circle cx="330" cy="240" r="12"/></g>'],
]
const cfg = loadConfig(), quieto = { auth: { persistSession: false, autoRefreshToken: false }, realtime: { transport: class {} } }
const db = createClient(cfg.url, cfg.serviceKey, quieto)
const ok = ({ error, data }, what) => {
  if (error) throw new Error(`${what}: ${error.message}`)
  return data
}

// Without its APP1 segments (Exif, XMP), which the Worker refuses.
function limpia(b) {
  const sale = [b.subarray(0, 2)]
  let i = 2
  while (b[i] === 0xff && b[i + 1] !== 0xda) {
    const fin = i + 2 + b.readUInt16BE(i + 2)
    if (b[i + 1] !== 0xe1) sale.push(b.subarray(i, fin))
    i = fin
  }
  const jpeg = Buffer.concat([...sale, b.subarray(i)])
  if (inspectJpeg(jpeg) !== 'ok') throw new Error('not a clean JPEG')
  return jpeg
}

async function baja(url, n) {
  const foto = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!foto.ok) throw new Error(`picture ${n}: ${foto.status}`)
  return limpia(Buffer.from(await foto.arrayBuffer()))
}
async function perro(id) {
  const n = FOTOS[+id.slice(-12)]
  if (!n) throw new Error('no picture chosen for it')
  return baja(`https://images.pexels.com/photos/${n}/pexels-photo-${n}.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=600&h=600`, n)
}
const persona = (n) => baja(`https://api.dicebear.com/9.x/notionists/jpg?seed=${n}&size=256&scale=135&translateY=12&backgroundColor=${FONDOS[n % FONDOS.length]}`, n)
let navegador
async function dibuja(fondo, dibujo, width = 256, height = 256) {
  const p = await (navegador ??= await chromium.launch()).newPage({ viewport: { width, height } })
  await p.setContent(`<body style="margin:0"><svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" fill="#fff" style="display:block;background:${fondo}">${dibujo}</svg>`)
  try { return limpia(await p.screenshot({ type: 'jpeg', quality: 90 })) } finally { await p.close() }
}
function producto(nombre) {
  const [, fondo, dibujo] = PRODUCTOS.find(([palabra]) => nombre.toLowerCase().includes(palabra)) ?? []
  if (!dibujo) throw new Error('no drawing for it')
  return dibuja(fondo, `<ellipse cx="320" cy="418" rx="190" ry="20" fill="#000" opacity=".1"/>${dibujo}`, 640, 480)
}

// Runs `hace` with the session of that account, opened with a link of the admin API instead of the password and closed at
// the end. Supabase verifies 30 links at once and then one every ten seconds.
async function como(uid, hace) {
  const { user } = ok(await db.auth.admin.getUserById(uid), uid)
  const suya = createClient(cfg.url, cfg.publishableKey, quieto)
  let r
  for (let i = 0; i < 9; i++) {
    const { properties } = ok(await db.auth.admin.generateLink({ type: 'magiclink', email: user.email }), uid)
    r = await suya.auth.verifyOtp({ token_hash: properties.hashed_token, type: 'magiclink' })
    if (r.error?.status !== 429) break
    await espera(11_000)
  }
  const { session } = ok(r, uid)
  try { return await hace(session.access_token) } finally { await suya.auth.signOut({ scope: 'local' }) }
}

async function subir(ruta, id, token, body) {
  const res = await fetch(`${cfg.fotosUrl}/${ruta}/${id}`, { method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': 'image/jpeg' }, body, signal: AbortSignal.timeout(20_000) })
  if (res.status !== 201) throw new Error(`Worker: ${res.status}`)
  return body.length
}

if (!cfg.fotosUrl) console.log('Sin FOTOS_URL: los datos se quedan sin fotos.')
else {
  let bytes = 0
  const mal = []
  for (const neg of ok(await db.from('negocios').select('id, nombre, owner_id, logo_at').like('slug', 'demo-%').order('id'), 'negocios')) {
    const perros = ok(await db.from('perros').select('id, nombre').eq('negocio_id', neg.id).eq('activo', true).is('foto_at', null).order('id'), 'perros')
    const gente = ok(await db.from('profiles').select('id, nombre, perfil_fotos(foto_at)').eq('negocio_id', neg.id).order('id'), 'personas')
      .filter((p) => !p.perfil_fotos && PERSONAS[+p.id.slice(-12)])
    const cosas = ok(await db.from('servicios').select('id, nombre').eq('negocio_id', neg.id).eq('activo', true).in('tipo', ['comida', 'accesorio']).is('foto_at', null).order('id'), 'productos')
    const marca = !neg.logo_at && LOGOS[+neg.id.slice(-12)]
    let n = 0
    const pon = (quien, hace) => hace().then((b) => { if (b) n++; bytes += b }, (e) => mal.push(`${neg.nombre}, ${quien}: ${e.message}`))
    if (perros.length || cosas.length || marca) await pon('dueño', () => como(neg.owner_id, async (token) => {
      for (const p of perros) await pon(p.nombre, async () => subir('p', p.id, token, await perro(p.id)))
      for (const s of cosas) await pon(s.nombre, async () => subir('s', s.id, token, await producto(s.nombre)))
      return marca ? subir('n', neg.id, token, await dibuja(...marca)) : 0
    }))
    for (const p of gente) await pon(p.nombre, () => como(p.id, async (token) => subir('u', p.id, token, await persona(PERSONAS[+p.id.slice(-12)]))))
    console.log(`${neg.nombre}: ${n} fotos nuevas`)
  }
  await navegador?.close()
  console.log(`${Math.round(bytes / 1024)} KB subidos.${mal.length ? ` Sin foto:\n  ${mal.join('\n  ')}` : ''}`)
}
