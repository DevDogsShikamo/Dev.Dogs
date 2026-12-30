// didit-sesion: the signed-in person asks to verify their identity. Opens a Didit session (document-only workflow)
// tied to the user id (vendor_data), stores it (didit_sesion_guardar) and returns the Didit URL to redirect to.
// Pure so node:test can run it (tests/security/didit.test.mjs); index.ts wires Supabase Auth, Didit and the RPC.

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/
// Each Didit session is paid. shortcut: 3 per person per 24 h is our own default, not a Didit rule; tune it with real use.
const MAX_SESIONES_DIA = 3
// Where Didit sends the person back. The Android app has no address of its own, only the scheme its manifest declares
// (scripts/android.mjs); it opens the app and nothing else: the result is always read again from the database.
const volver = (origin, ruta) => (origin === 'https://localhost' ? `devdogs://${ruta}` : `${origin}/${ruta}`)
const json = (body, status, headers) => Response.json(body, { status, headers })
// The monthly Didit budget (20261216100001): no cap left, or no answer from the check, means no paid session.
const sinCupo = async (getCupo, facial) => !(await getCupo(facial).catch(() => false))

export async function handle(req, deps) {
  const { origins, getUser, tomarTurno, soltarTurno } = deps
  const origin = req.headers.get('origin') || ''
  if (!origins.includes(origin) && !LOCAL.test(origin)) return json({ error: 'origin' }, 403, { Vary: 'Origin' })
  const headers = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return json({ error: 'method' }, 405, headers)

  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  const user = token ? await getUser(token).catch(() => null) : null
  if (!user?.id) return json({ error: 'no_autenticado' }, 401, headers)
  const body = await req.json().catch(() => null)

  // One request per person at a time (TASK-057 A1): the checks below read and the save writes after Didit answers, so
  // without the turn many requests at once would all pass them. No answer from the database: no session.
  const turno = await tomarTurno(user.id).catch(() => undefined)
  if (turno === undefined) return json({ error: 'no_guardado' }, 500, headers)
  if (turno) return json({ error: turno }, turno === 'limite_mes' ? 429 : 409, headers)
  try {
    return await abrir(user, body, origin, headers, deps)
  } finally {
    await soltarTurno(user.id).catch(() => {}) // lost by itself after 5 minutes
  }
}

async function abrir(user, body, origin, headers, { getEstado, createSession, saveSession, getReverificacion, saveReverificacion, getCupo }) {
  // Re-verification before deleting the account (20261209120001): a verified person proves with a selfie (document
  // + liveness + face match) that they hold it. The webhook decides; this only opens the session.
  if (body?.reverificar === true) {
    const r = await getReverificacion(user.id).catch(() => undefined)
    if (r === undefined) return json({ error: 'no_guardado' }, 500, headers)
    if (!r?.aprobada) return json({ error: 'sin_verificar' }, 409, headers)
    if (r.minutos != null && r.minutos < 10) return json({ error: 'en_curso' }, 409, headers)
    if ((r.intentos ?? 0) >= MAX_SESIONES_DIA) return json({ error: 'limite' }, 429, headers)
    if (await sinCupo(getCupo, true)) return json({ error: 'cupo_agotado' }, 503, headers)
    const s = await createSession({ vendorData: user.id, callback: volver(origin, 'mis-datos'), facial: true }).catch(() => null)
    if (!s?.session_id || !s?.url) return json({ error: 'didit_no_disponible' }, 502, headers)
    const ok = await saveReverificacion(user.id, s.session_id)
    if (ok?.error) return json({ error: 'no_guardado' }, 500, headers)
    return json({ url: s.url }, 200, headers)
  }

  // Checked BEFORE opening a Didit session, so no orphan session is created (and paid): no document, already
  // approved, a session opened less than 10 minutes ago (double click, two tabs), the case only support can solve
  // (document approved on another account), or too many sessions in 24 hours. no_coincide (no number read) may retry.
  const e = await getEstado(user.id).catch(() => undefined)
  if (e === undefined) return json({ error: 'no_guardado' }, 500, headers)
  const refuse = !e ? 'sin_documento' : e.estado === 'aprobado' ? 'ya_verificado'
    : e.estado === 'en_uso' ? 'soporte'
    : e.estado === 'en_proceso' && e.minutos != null && e.minutos < 10 ? 'en_curso' : null
  if (refuse) return json({ error: refuse }, 409, headers)
  if ((e.intentos ?? 0) >= MAX_SESIONES_DIA) return json({ error: 'limite' }, 429, headers)

  // Optional face verification (liveness + face match, SDD-5): only an explicit { facial: true } picks that workflow.
  const facial = body?.facial === true
  if (await sinCupo(getCupo, facial)) return json({ error: 'cupo_agotado' }, 503, headers)
  // Didit sends the person back to the gate route: once approved its guard turns false and the chain opens the portal.
  const session = await createSession({ vendorData: user.id, callback: volver(origin, 'verificar-documento'), facial }).catch(() => null)
  if (!session?.session_id || !session?.url) return json({ error: 'didit_no_disponible' }, 502, headers)

  const saved = await saveSession(user.id, session.session_id, facial)
  if (saved?.error) {
    const code = /sin_documento|ya_verificado/.exec(saved.error)?.[0] ?? 'no_guardado'
    return json({ error: code }, code === 'no_guardado' ? 500 : 409, headers)
  }
  return json({ url: session.url }, 200, headers)
}
