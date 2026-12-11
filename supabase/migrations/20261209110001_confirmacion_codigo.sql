-- Step-up confirmation (owner decision, 2026-12-09): money, people and legal-data actions require a session
-- that confirmed an emailed code in the last 15 minutes. The proof is the signed JWT itself: verifying the code
-- starts a session whose amr claim holds {method: "otp", timestamp}. No new table, nothing the browser can fake.
-- Support (service_role) and jobs are not signed-in people and are not asked.

create function public.confirmacion_exigir() returns void
  language plpgsql stable set search_path = '' as
$$
declare v_jwt jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
begin
  if v_jwt is null or v_jwt ->> 'role' is distinct from 'authenticated' then return; end if;
  if not exists (select 1 from jsonb_array_elements(coalesce(v_jwt -> 'amr', '[]')) a
                  where a ->> 'method' in ('otp', 'magiclink')
                    and (a ->> 'timestamp')::bigint >= extract(epoch from now()) - 900) then
    raise exception 'confirmacion_requerida' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function public.confirmacion_exigir() from public, anon;
grant execute on function public.confirmacion_exigir() to authenticated;

DO $$
declare fn regprocedure; f text; i int;
begin
  foreach fn in array array['public.cobro_marcar(uuid)', 'public.permiso_finanzas_set(uuid, boolean)', 'public.miembro_dar_de_baja(uuid)',
                            'public.perro_dueno_principal(uuid, uuid)', 'public.coduenio_agregar(uuid, uuid)', 'public.coduenio_quitar(uuid, uuid)',
                            'public.negocio_identidad_guardar(text, text, text, text, text, text)']::regprocedure[] loop
    f := pg_get_functiondef(fn);
    i := position(E'\nbegin\n' in f);
    if i = 0 then raise exception '% changed: update this migration', fn; end if;
    execute overlay(f placing E'\nbegin\n  perform public.confirmacion_exigir();\n' from i for 7);
  end loop;
end $$;
