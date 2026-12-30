-- TASK-056 F5: a walk marked without signal syncs minutes or hours later, and the owner read the sync time as the
-- pickup/drop-off hour. paseo_marcar now takes p_hecho (when the walker pressed, stamped on the device, outbox.ts). It
-- is trusted only when it falls on that walk's own day in Bogota and is not in the future -- otherwise the stored hour
-- would land on the wrong date and read as a future time -- and a drop-off is never stamped before its pickup; else the
-- server's own clock, as before. An online mark sends no p_hecho, so it keeps the server time. The audit records the
-- real change. The 3-arg function is replaced by a 4-arg one; p_nota and p_hecho default to null, so the current app
-- (which sends neither, or only p_nota) keeps working. Body otherwise that of 20261030100002_paseo_miembro.sql.
drop function if exists public.paseo_marcar(uuid[], text, text);

create function public.paseo_marcar(p_ids uuid[], p_estado text, p_nota text default null, p_hecho timestamptz default null)
  returns void language plpgsql security definer set search_path = '' as
$$
declare
  v_hoy  date := (now() at time zone 'America/Bogota')::date;
  v_hora text;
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

  for r in select id, estado, fecha, detalle from public.prestaciones
           where id = any(p_ids) and cuidador_id = auth.uid() and negocio_id = public.my_negocio() order by id for update
  loop
    continue when r.estado = p_estado or r.estado in ('no_asistio', 'cancelado');
    if r.fecha is null or r.fecha not between v_hoy - 1 and v_hoy then raise exception 'fuera_de_ventana'; end if;
    if not ((p_estado = 'en_curso' and r.estado = 'programado') or (p_estado = 'finalizado' and r.estado = 'en_curso')) then
      raise exception 'transicion_invalida';
    end if;
    -- R4: trust the hour the walker pressed only when it sits on this walk's own Bogota day and is not in the future,
    -- so it can never read as a future time; a drop-off is never before its pickup. Otherwise the server clock.
    v_hora := to_char(now() at time zone 'America/Bogota', 'HH24:MI');
    if p_hecho is not null and p_hecho <= now() and (p_hecho at time zone 'America/Bogota')::date = r.fecha then
      v_hora := to_char(p_hecho at time zone 'America/Bogota', 'HH24:MI');
      if p_estado = 'finalizado' and v_hora < coalesce(r.detalle ->> 'hora_recibido', '') then
        v_hora := to_char(now() at time zone 'America/Bogota', 'HH24:MI');
      end if;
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

revoke execute on function public.paseo_marcar(uuid[], text, text, timestamptz) from public, anon;
grant execute on function public.paseo_marcar(uuid[], text, text, timestamptz) to authenticated;
