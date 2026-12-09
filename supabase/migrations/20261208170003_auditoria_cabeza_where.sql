-- Fix for 20261208170002: API requests run with pg-safeupdate, which refuses an UPDATE without WHERE even
-- inside a trigger, so every audited write through the API failed.
create or replace function public.auditoria_encadenar() returns trigger
  language plpgsql security definer set search_path = '' as
$$
declare v_id bigint; v_hash bytea;
begin
  perform pg_advisory_xact_lock(2482);
  select id, hash into v_id, v_hash from public.auditoria_cabeza where unica;
  new.anterior := v_id;
  new.hash := public.auditoria_huella(new, v_hash);
  update public.auditoria_cabeza set id = new.id, hash = new.hash where unica;
  return new;
end;
$$;
