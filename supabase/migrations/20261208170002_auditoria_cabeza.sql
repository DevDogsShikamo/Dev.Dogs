-- Fix for 20261208170001: the chain linked each row to the highest id, but ids are handed out before the
-- lock, so a writer holding a lower id could commit after a higher one and the chain forked (ATK-20).
-- The last written row is now kept in a one-row head table, read and moved under the same lock.
create table public.auditoria_cabeza (
  unica  boolean primary key default true check (unica),
  id     bigint,
  hash   bytea
);
alter table public.auditoria_cabeza enable row level security;
revoke all on public.auditoria_cabeza from public, anon, authenticated, service_role;

create or replace function public.auditoria_encadenar() returns trigger
  language plpgsql security definer set search_path = '' as
$$
declare v_id bigint; v_hash bytea;
begin
  perform pg_advisory_xact_lock(2482);
  select id, hash into v_id, v_hash from public.auditoria_cabeza;
  new.anterior := v_id;
  new.hash := public.auditoria_huella(new, v_hash);
  update public.auditoria_cabeza set id = new.id, hash = new.hash;
  return new;
end;
$$;

-- Relink every row in id order (the log is hours old; nothing is lost) and set the head.
alter table public.auditoria disable trigger trg_auditoria_inmutable;
DO $$
declare r public.auditoria; v_id bigint; v_hash bytea;
begin
  lock table public.auditoria in exclusive mode; -- no writer slips in while relinking
  for r in select * from public.auditoria order by id loop
    r.anterior := v_id;
    update public.auditoria set anterior = r.anterior, hash = public.auditoria_huella(r, v_hash) where id = r.id
      returning id, hash into v_id, v_hash;
  end loop;
  insert into public.auditoria_cabeza (id, hash) values (v_id, v_hash);
end $$;
alter table public.auditoria enable trigger trg_auditoria_inmutable;
