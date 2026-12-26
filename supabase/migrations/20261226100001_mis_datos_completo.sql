-- "Descargar mis datos" (Ley 1581 art. 14) carries what the data policy says is kept about the person. It dated from
-- 20261019130001 and missed what came later: the identity document, the other acceptances, the walker's verification,
-- the owner's legal data, the pickup point, the monthly plans, the reports the person filed and what the WhatsApp bot
-- understood. Same rule as before: every subquery is keyed on the caller's id or on the caller's active perro_duenos
-- rows, and no other person's id, name, phone or email goes in. The activity log and the risk signals stay out: the
-- policy says only DevDogs reads them.
create or replace function public.mis_datos_exportar() returns jsonb
  language plpgsql stable security definer set search_path = '' as
$$
declare
  v_uid     uuid := auth.uid();
  v_cliente boolean;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  v_cliente := coalesce((select p.rol = 'cliente' from public.profiles p where p.id = v_uid), false);
  return jsonb_build_object(
    'generado_at', now(),
    'cuenta', (select jsonb_build_object('email', u.email, 'creada_at', u.created_at) from auth.users u where u.id = v_uid),
    'perfil', (select jsonb_build_object('nombre', p.nombre, 'rol', p.rol, 'creado_at', p.created_at,
                 'horario', p.horario, 'vacaciones', p.vacaciones, 'verificado_at', p.verificado_at)
                 from public.profiles p where p.id = v_uid),
    'telefono', (select c.telefono from public.contactos c where c.user_id = v_uid),
    'documento', public.mi_identidad(),
    'negocio', (select jsonb_build_object('nombre', n.nombre, 'tipo', n.tipo, 'soy_dueno', n.owner_id = v_uid)
                  from public.profiles p join public.negocios n on n.id = p.negocio_id where p.id = v_uid),
    'datos_legales', (select to_jsonb(i) - 'negocio_id' from public.negocio_identidad i
                        join public.negocios n on n.id = i.negocio_id where n.owner_id = v_uid),
    'salario_fijo', (select m.salario_fijo from public.nomina m where m.user_id = v_uid),
    'consentimientos', coalesce((select jsonb_agg(jsonb_build_object('version', c.policy_version, 'finalidad', c.finalidad,
                         'aceptado_at', c.aceptado_at) order by c.aceptado_at)
                         from public.consentimientos c where c.user_id = v_uid), '[]'::jsonb),
    'aceptaciones', coalesce((select jsonb_agg(jsonb_build_object('documento', a.tipo, 'negocio', n.nombre, 'version', a.version,
                      'aceptado_at', a.aceptado_at) order by a.aceptado_at)
                      from public.aceptaciones a join public.negocios n on n.id = a.negocio_id where a.user_id = v_uid), '[]'::jsonb),
    'resenas', coalesce((select jsonb_agg(jsonb_build_object('negocio', n.nombre, 'rating', r.rating, 'texto', r.texto,
                 'publicar_nombre', r.publicar_nombre, 'estado', r.estado, 'creada_at', r.created_at) order by r.created_at)
                 from public.resenas r join public.negocios n on n.id = r.negocio_id where r.autor_id = v_uid), '[]'::jsonb),
    'solicitudes', coalesce((select jsonb_agg(jsonb_build_object('tipo', s.tipo, 'detalle', s.detalle, 'estado', s.estado,
                     'creada_at', s.created_at, 'vence_at', s.vence_at, 'respondida_at', s.respondida_at, 'respuesta', s.respuesta)
                     order by s.created_at) from public.solicitudes_datos s where s.user_id = v_uid), '[]'::jsonb),
    'incidentes_reportados', coalesce((select jsonb_agg(jsonb_build_object('tipo', i.tipo, 'descripcion', i.descripcion,
                               'creado_at', i.created_at) order by i.created_at)
                               from public.incidentes i where i.reportado_por = v_uid), '[]'::jsonb),
    'fotos_reportadas', coalesce((select jsonb_agg(jsonb_build_object('motivo', f.motivo, 'creado_at', f.created_at) order by f.created_at)
                          from public.fotos_reportes f where f.reportado_por = v_uid), '[]'::jsonb),
    'whatsapp', jsonb_build_object(
      'mensajes', coalesce((select jsonb_agg(jsonb_build_object('tipo', m.tipo, 'negocio', n.nombre, 'recibido_at', m.created_at,
                    'confirmado', m.usada_por is not null,
                    'entendido', m.plan || jsonb_build_object('perros', (select coalesce(jsonb_agg(d.nombre order by d.nombre), '[]'::jsonb)
                                   from public.perros d where d.id::text in (select jsonb_array_elements_text(m.plan -> 'perros')))))
                    order by m.created_at)
                    from public.whatsapp_mensajes m join public.negocios n on n.id = m.negocio_id where m.autor = v_uid), '[]'::jsonb),
      'apodos', coalesce((select jsonb_agg(jsonb_build_object('apodo', a.apodo, 'creado_at', a.created_at) order by a.created_at)
                  from public.whatsapp_apodos a where a.autor = v_uid), '[]'::jsonb)),
    'perros', case when not v_cliente then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object(
                'nombre', d.nombre, 'raza', d.raza, 'tamano', d.tamano, 'conducta', d.conducta, 'tips', d.tips,
                'activo', d.activo, 'mi_rol', pd.rol,
                'punto_recogida', (select jsonb_build_object('lat', r.lat, 'lng', r.lng, 'nota', r.nota, 'guardado_at', r.updated_at)
                                     from public.perro_recogida r where r.perro_id = d.id)) order by d.nombre)
                from public.perro_duenos pd join public.perros d on d.id = pd.perro_id
               where pd.dueno_id = v_uid and pd.estado = 'activo'), '[]'::jsonb) end,
    'planes', case when not v_cliente then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object(
                'perro', d.nombre, 'servicio', sv.nombre, 'precio_mensual', s.precio_mensual, 'estado', s.estado,
                'inicio', s.inicio, 'fin', s.fin) order by s.inicio, d.nombre)
                from public.perro_duenos pd
                join public.suscripciones s on s.perro_id = pd.perro_id
                join public.perros d on d.id = s.perro_id
                left join public.servicios sv on sv.id = s.servicio_id
               where pd.dueno_id = v_uid and pd.estado = 'activo'), '[]'::jsonb) end,
    'servicios', case when not v_cliente then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object(
                'fecha', pr.fecha, 'hora', pr.detalle ->> 'hora', 'perro', d.nombre, 'servicio', coalesce(sv.nombre, pr.tipo),
                'estado', pr.estado, 'precio', cb.precio_aplicado, 'cobrable', cb.cobrable, 'cobrado', cb.cobrado)
                order by pr.fecha, d.nombre)
                from public.perro_duenos pd
                join public.prestaciones pr on pr.perro_id = pd.perro_id
                join public.perros d on d.id = pr.perro_id
                left join public.servicios sv on sv.id = pr.servicio_id
                left join public.cobros cb on cb.prestacion_id = pr.id
               where pd.dueno_id = v_uid and pd.estado = 'activo'), '[]'::jsonb) end
  );
end;
$$;
