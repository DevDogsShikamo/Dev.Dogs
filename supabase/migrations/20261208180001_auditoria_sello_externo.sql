-- The daily seal leaves the database: the photo Worker copies it every morning to write-once R2 storage
-- (sellos/<dia>.json under a bucket lock), so rewriting the audit history would need both the database and
-- the Cloudflare account. The seal is only a day and a SHA-256: no ids, no data.

-- What the Worker copies. Public on purpose: a hash reveals nothing, and anyone may witness it.
create function public.auditoria_sello_publico() returns table (dia date, hash text)
  language sql stable security definer set search_path = '' as
$$ select s.dia, encode(s.hash, 'hex') from public.auditoria_sellos s order by s.dia desc limit 1 $$;
revoke execute on function public.auditoria_sello_publico() from public;
grant execute on function public.auditoria_sello_publico() to anon, authenticated, service_role;

-- The check against a copy taken from R2: the sealed row must still be in the log with the same hash and
-- the chain must hold. False means the history was rewritten after that day.
create function public.auditoria_sello_confirmar(p_hash text) returns boolean
  language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.auditoria where hash = decode(p_hash, 'hex')) and public.auditoria_verificar() is null $$;
revoke execute on function public.auditoria_sello_confirmar(text) from public, anon, authenticated;
grant execute on function public.auditoria_sello_confirmar(text) to service_role;
