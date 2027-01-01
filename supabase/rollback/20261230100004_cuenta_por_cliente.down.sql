-- Back to 20261013160001_s4a2_rpcs.sql: only the name. The app then gives each dog its own account.
drop function public.perro_duenos_nombres();
create function public.perro_duenos_nombres() returns table(perro_id uuid, nombre text)
  language plpgsql stable security definer set search_path = '' as
$$
#variable_conflict use_column
begin
  perform public.assert_gestor(public.my_negocio());
  return query
    select pd.perro_id, pr.nombre
    from public.perro_duenos pd
    join public.perros pe on pe.id = pd.perro_id and pe.negocio_id = public.my_negocio()
    join public.profiles pr on pr.id = pd.dueno_id
    where pd.rol = 'principal' and pd.estado = 'activo';
end;
$$;
revoke execute on function public.perro_duenos_nombres() from public, anon;
grant execute on function public.perro_duenos_nombres() to authenticated;
