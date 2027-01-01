-- Inverse of 20261230100001_paseo_hecho.sql: restores paseo_marcar(uuid[], text, text) of 20261030100002.
drop function if exists public.paseo_marcar(uuid[], text, text, timestamptz);

create function public.paseo_marcar(p_ids uuid[], p_estado text, p_nota text default null)
  returns void language plpgsql security definer set search_path = '' as
$$
declare
  v_hoy  date := (now() at time zone 'America/Bogota')::date;
  v_hora text := to_char(now() at time zone 'America/Bogota', 'HH24:MI');
  r record;
begin
  if auth.uid() is null then raise exception 'no_autorizado' using errcode = '42501'; end if;
  if p_estado is null or p_estado not in ('en_curso', 'finalizado') then raise exception 'estado_invalido'; end if;
  if p_ids is null or cardinality(p_ids) not between 1 and 50 then raise exception 'ids_invalidos'; end if;
  if length(coalesce(p_nota, '')) > 500 then raise exception 'nota_demasiado_larga'; end if;
  if (select count(*) from public.prestaciones where id = any(p_ids) and cuidador_id = auth.uid() and negocio_id = public.my_negocio())
     <> (select count(distinct x) from unnest(p_ids) x) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  for r in select id, estado, fecha from public.prestaciones
           where id = any(p_ids) and cuidador_id = auth.uid() and negocio_id = public.my_negocio() order by id for update
  loop
    continue when r.estado = p_estado or r.estado in ('no_asistio', 'cancelado');
    if r.fecha is null or r.fecha not between v_hoy - 1 and v_hoy then raise exception 'fuera_de_ventana'; end if;
    if not ((p_estado = 'en_curso' and r.estado = 'programado') or (p_estado = 'finalizado' and r.estado = 'en_curso')) then
      raise exception 'transicion_invalida';
    end if;
    update public.prestaciones
      set estado = p_estado,
          detalle = coalesce(detalle, '{}'::jsonb)
            || jsonb_build_object(case p_estado when 'en_curso' then 'hora_recibido' else 'hora_entrega' end, v_hora)
            || case when length(trim(coalesce(p_nota, ''))) > 0 then jsonb_build_object('nota', p_nota) else '{}'::jsonb end
      where id = r.id;
  end loop;
end;
$$;
revoke execute on function public.paseo_marcar(uuid[], text, text) from public, anon;
grant execute on function public.paseo_marcar(uuid[], text, text) to authenticated;
