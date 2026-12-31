// A photo for every dog of the demo businesses on STAGING (never production: loadConfig refuses it). seed_demo_lleno.mjs
// runs it at the end; alone it needs no password. A dog that already has a photo keeps it.
// The pictures come from Pexels (https://www.pexels.com/license/: free to use, no attribution needed) and are not in the
// repository: https://www.pexels.com/photo/<number>/. They go in as the app does it, through the photo Worker and as the
// owner of each business.
//
//   FOTOS_URL='https://…' node supabase/seed_demo_fotos.mjs     (the staging photo Worker)
import { createClient } from '@supabase/supabase-js'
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
}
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

async function subir(id, token) {
  const n = FOTOS[+id.slice(-12)]
  if (!n) throw new Error('no picture chosen for it')
  const foto = await fetch(`https://images.pexels.com/photos/${n}/pexels-photo-${n}.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=600&h=600`, { signal: AbortSignal.timeout(20_000) })
  if (!foto.ok) throw new Error(`picture ${n}: ${foto.status}`)
  const body = limpia(Buffer.from(await foto.arrayBuffer()))
  const res = await fetch(`${cfg.fotosUrl}/p/${id}`, { method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': 'image/jpeg' }, body, signal: AbortSignal.timeout(20_000) })
  if (res.status !== 201) throw new Error(`Worker: ${res.status}`)
  return body.length
}

if (!cfg.fotosUrl) console.log('Sin FOTOS_URL: los perros se quedan sin foto.')
else {
  let bytes = 0
  const mal = []
  for (const neg of ok(await db.from('negocios').select('id, nombre, owner_id').like('slug', 'demo-%').order('id'), 'negocios')) {
    const perros = ok(await db.from('perros').select('id, nombre').eq('negocio_id', neg.id).eq('activo', true).is('foto_at', null).order('id'), 'perros')
    if (!perros.length) continue
    // The owner's session, with a link of the admin API instead of the password; it is closed at the end.
    const { user } = ok(await db.auth.admin.getUserById(neg.owner_id), neg.nombre)
    const { properties } = ok(await db.auth.admin.generateLink({ type: 'magiclink', email: user.email }), neg.nombre)
    const duenio = createClient(cfg.url, cfg.publishableKey, quieto)
    const { session } = ok(await duenio.auth.verifyOtp({ token_hash: properties.hashed_token, type: 'magiclink' }), neg.nombre)
    let n = 0
    for (const p of perros) await subir(p.id, session.access_token).then((b) => { n++; bytes += b }, (e) => mal.push(`${neg.nombre}, ${p.nombre}: ${e.message}`))
    await duenio.auth.signOut({ scope: 'local' })
    console.log(`${neg.nombre}: ${n} fotos nuevas`)
  }
  console.log(`${Math.round(bytes / 1024)} KB subidos.${mal.length ? ` Sin foto:\n  ${mal.join('\n  ')}` : ''}`)
}
