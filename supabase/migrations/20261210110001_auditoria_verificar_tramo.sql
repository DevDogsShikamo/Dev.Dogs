-- The chain check walked the whole audit log row by row: at ~80k rows it took ~16 s, past the API statement
-- timeout, so confirming a seal (auditoria_sello_confirmar) and the evidence package (caso_evidencia) failed, and
-- the log only grows. Now the check is one set-based query over a stretch of ids:
--   * auditoria_verificar()            the whole chain, as before (support, from the SQL editor);
--   * auditoria_verificar(desde, hasta) only that stretch, each row still checked against its predecessor;
--   * a seal is confirmed over its own day (from the previous seal to the sealed row): earlier days are covered by
--     their own seals, whose copies live outside the database (R2), so a rewrite of an older day still shows there;
--   * the evidence package checks the stretch of its period and lists the seals that anchor it.
-- Same answer as before: null when intact, else the first row with a broken link, or failing that the row
-- before a removed one.

drop function public.auditoria_verificar();
create function public.auditoria_verificar(p_desde bigint default null, p_hasta bigint default null) returns bigint
  language sql stable security definer set search_path = '' as
$$
  with lim as (select coalesce(p_desde, min(id)) d, coalesce(p_hasta, max(id)) h, min(id) primero, max(id) ultimo from public.auditoria)
  select coalesce((
    -- A row whose predecessor is gone, a non-first row without one, or a hash that no longer matches.
    select min(a.id) from public.auditoria a cross join lim left join public.auditoria p on p.id = a.anterior
     where a.id between lim.d and lim.h
       and ((a.anterior is not null and p.id is null)
            or (a.anterior is null and a.id <> lim.primero)
            or a.hash is distinct from public.auditoria_huella(a, p.hash))
  ), (
    -- A removed row leaves a gap: every row but the head must be someone's predecessor.
    select min(a.id) from public.auditoria a cross join lim
     where a.id between lim.d and lim.h and a.id <> lim.ultimo
       and not exists (select 1 from public.auditoria b where b.anterior = a.id)
  ))
$$;
revoke execute on function public.auditoria_verificar(bigint, bigint) from public, anon, authenticated;
grant execute on function public.auditoria_verificar(bigint, bigint) to service_role;
-- The gap check looks rows up by predecessor.
create index auditoria_anterior on public.auditoria (anterior);

create or replace function public.auditoria_sello_confirmar(p_hash text) returns boolean
  language sql stable security definer set search_path = '' as
$$
  select exists (select 1 from public.auditoria where hash = decode(p_hash, 'hex'))
     and public.auditoria_verificar(
           (select max(s.ultimo_id) from public.auditoria_sellos s
             where s.ultimo_id < (select id from public.auditoria where hash = decode(p_hash, 'hex'))),
           (select id from public.auditoria where hash = decode(p_hash, 'hex'))) is null
$$;

-- caso_evidencia: the same body, checking only the stretch of its period.
DO $$
declare f text := pg_get_functiondef('public.caso_evidencia(uuid[], timestamptz, timestamptz, text, text)'::regprocedure);
begin
  if position('v_roto := public.auditoria_verificar();' in f) = 0 then raise exception 'caso_evidencia changed: update this migration'; end if;
  execute replace(f, 'v_roto := public.auditoria_verificar();',
    -- An empty period checks nothing (desde past hasta) instead of falling back to the whole chain.
    'v_roto := public.auditoria_verificar(coalesce((select min(id) from public.auditoria where at >= p_desde), (select max(id) + 1 from public.auditoria)),
                                          coalesce((select max(id) from public.auditoria where at <= p_hasta), 0));');
end $$;
