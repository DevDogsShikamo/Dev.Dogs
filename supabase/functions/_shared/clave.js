// The project's own API keys, provided by the platform. The current ones come in a JSON dictionary by name; the legacy
// variables stop being issued in 2027 and stay as the fallback of a project that has no new keys yet.
// https://supabase.com/docs/guides/functions/secrets
const elegir = (env, nuevas, vieja) => JSON.parse(env(nuevas) || "{}").default || env(vieja);

export const claveSecreta = (env) => elegir(env, "SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
export const clavePublica = (env) => elegir(env, "SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
