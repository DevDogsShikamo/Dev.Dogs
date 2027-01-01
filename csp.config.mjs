// Content-Security-Policy of the built site: the single source of truth.
// scripts/csp-inject.mjs writes it into dist/index.html as a <meta>: `npm run build` for production and
// `npm run build:pruebas` for the test site (staging hosts). The source index.html carries none, because
// `muten dev` injects inline/eval HMR scripts that script-src 'self' would block.
// img-src has no https: on purpose (TASK-057 A8): every picture is of the site or of the photo Worker, and walk photos are
// blob: images fetched from it (connect-src). frame-ancestors and HSTS need response headers: public/_headers.
// The third is the site itself, where the apps read the translations (docs/sdd/TASK-054.md): production has none until there is a domain.
export const HOSTS = {
  produccion: ['agutaluxzruuthbbagkh.supabase.co', 'https://devdogs-fotos.devdogsco.workers.dev', ''],
  pruebas: ['ruutxrqocwphzufenzti.supabase.co', 'https://devdogs-fotos-staging.devdogsco.workers.dev', 'https://devdogs-pruebas.devdogsco.workers.dev'],
}

export function csp(entorno) {
  const [supabase, fotos, web] = HOSTS[entorno]
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:", // data: the manual's brush font is embedded (public/manual/devdogs-manual.js)
    `img-src 'self' data: blob: ${fotos}`,
    `connect-src 'self' https://${supabase} wss://${supabase} ${fotos} ${web}`.trim(),
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
}

export const CSP = csp('produccion')
