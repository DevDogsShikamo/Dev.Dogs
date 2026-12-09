-- Deleting an outing no longer takes away a walk that was only moved into it for one day (mover_perro modo hoy):
-- after the delete, each dog that had a walk there gets its own active outings re-materialised, so the missing
-- walk comes back where it belongs (agenda_materializar: recurrence, catalogue price, one walk per dog/outing/date,
-- skips a full outing instead of failing). Members of the deleted outing lose their future walks as before.
create or replace function public.grupo_eliminar(p_grupo uuid) returns void
  language plpgsql security definer set search_path = '' as
$$
declare
  v_neg   uuid;
  v_perros uuid[];
  m record;
begin
  select negocio_id into v_neg from public.grupos where id = p_grupo;
  perform public.assert_gestor(v_neg);
  select coalesce(array_agg(distinct p.perro_id), '{}') into v_perros
    from public.prestaciones p where p.grupo_id = p_grupo and public.agenda_editable(p);
  update public.grupos set activo = false where id = p_grupo;
  update public.grupo_membresias set activo = false where grupo_id = p_grupo;
  delete from public.prestaciones p where p.grupo_id = p_grupo and public.agenda_editable(p);
  for m in
    select gm.id from public.grupo_membresias gm join public.grupos g on g.id = gm.grupo_id
     where gm.perro_id = any (v_perros) and gm.grupo_id <> p_grupo and g.negocio_id = v_neg
       and coalesce(gm.activo, true) and coalesce(g.activo, true)
  loop
    perform public.agenda_materializar(m.id);
  end loop;
end;
$$;
revoke execute on function public.grupo_eliminar(uuid) from public, anon;
grant execute on function public.grupo_eliminar(uuid) to authenticated;
