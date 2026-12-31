-- TASK-058: the account of each client. perro_duenos_nombres also gives the id of the principal owner and the name of the
-- dog: without the id two clients with the same name would share an account. Who may call it does not change, and the
-- office already reads both names, the ids of the clients and those of the dogs.
drop function public.perro_duenos_nombres();
create function public.perro_duenos_nombres() returns table(perro_id uuid, nombre text, dueno_id uuid, perro text)
  language plpgsql stable security definer set search_path = '' as
$$
#variable_conflict use_column
begin
  perform public.assert_gestor(public.my_negocio());
  return query
    select pd.perro_id, pr.nombre, pd.dueno_id, pe.nombre
    from public.perro_duenos pd
    join public.perros pe on pe.id = pd.perro_id and pe.negocio_id = public.my_negocio()
    join public.profiles pr on pr.id = pd.dueno_id
    where pd.rol = 'principal' and pd.estado = 'activo';
end;
$$;
revoke execute on function public.perro_duenos_nombres() from public, anon;
grant execute on function public.perro_duenos_nombres() to authenticated;
