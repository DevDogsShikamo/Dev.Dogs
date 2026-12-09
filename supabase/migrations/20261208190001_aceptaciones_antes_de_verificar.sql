-- Fix for 20261208130001: my_negocio() now requires an approved identity, but signup asks a new owner or
-- client to accept the business terms / role notice BEFORE Didit verifies them. The acceptance functions
-- read and write only the caller's own acceptances, never business data, so they use the business of the
-- caller's profile without the verification gate. Every portal read and write still goes through my_negocio().

create function public.mi_negocio_registro() returns uuid
  language sql stable security definer set search_path = '' as
$$ select negocio_id from public.profiles where id = auth.uid() and not exists (select 1 from public.cuentas_congeladas where user_id = auth.uid()) $$;
revoke execute on function public.mi_negocio_registro() from public, anon, authenticated;

create function public.es_dueno_registro() returns boolean
  language sql stable security definer set search_path = '' as
$$ select coalesce(exists (select 1 from public.negocios where id = public.mi_negocio_registro() and owner_id = auth.uid()), false) $$;
revoke execute on function public.es_dueno_registro() from public, anon, authenticated;

DO $$
declare f text; fn regprocedure;
begin
  foreach fn in array array['public.aceptacion_pendiente()'::regprocedure, 'public.aceptado(text)'::regprocedure,
                            'public.aceptacion_registrar(text, text)'::regprocedure] loop
    f := pg_get_functiondef(fn);
    if position('public.my_negocio()' in f) = 0 then raise exception '% changed: update this migration', fn; end if;
    execute replace(replace(f, 'public.my_negocio()', 'public.mi_negocio_registro()'), 'public.is_owner()', 'public.es_dueno_registro()');
  end loop;
end $$;
