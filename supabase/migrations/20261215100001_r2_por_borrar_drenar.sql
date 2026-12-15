-- r2_por_borrar had no consumer: the profile photo of a dog removed by cuentas_purgar stayed in R2 for ever, while
-- the data policy says the file is deleted when the dog is removed. The photo Worker drains it in its daily run.
-- The Worker holds only the publishable key, so these two functions are open to anon but answer only to the holder
-- of a random secret kept in Vault (set it on the Worker as R2_DRENAR_SECRETO, see supabase/README.md). The Worker
-- deletes only keys shaped p/<negocio>/<perro>.jpg, so a forged row cannot reach the evidence copies (r/) or the
-- audit seals (sellos/).

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'dd_r2_drenar') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'dd_r2_drenar',
                                'Secret of the photo Worker to drain r2_por_borrar (Worker secret R2_DRENAR_SECRETO)');
  end if;
end;
$$;

create function public.r2_drenar_autorizado(p_secreto text) returns boolean
  language sql stable security definer set search_path = '' as
$$ select p_secreto is not null and p_secreto = (select decrypted_secret from vault.decrypted_secrets where name = 'dd_r2_drenar') $$;
revoke execute on function public.r2_drenar_autorizado(text) from public, anon, authenticated;

-- The oldest pending keys, at most 100 per run.
create function public.r2_por_borrar_tomar(p_secreto text) returns setof text
  language plpgsql stable security definer set search_path = '' as
$$
begin
  if not public.r2_drenar_autorizado(p_secreto) then raise exception 'no_autorizado' using errcode = '42501'; end if;
  return query select clave from public.r2_por_borrar order by at, clave limit 100;
end;
$$;

-- The keys the Worker deleted leave the queue.
create function public.r2_por_borrar_hecho(p_secreto text, p_claves text[]) returns integer
  language plpgsql security definer set search_path = '' as
$$
declare n integer;
begin
  if not public.r2_drenar_autorizado(p_secreto) then raise exception 'no_autorizado' using errcode = '42501'; end if;
  delete from public.r2_por_borrar where clave = any (p_claves);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.r2_por_borrar_tomar(text) from public;
revoke execute on function public.r2_por_borrar_hecho(text, text[]) from public;
grant execute on function public.r2_por_borrar_tomar(text) to anon, service_role;
grant execute on function public.r2_por_borrar_hecho(text, text[]) to anon, service_role;
