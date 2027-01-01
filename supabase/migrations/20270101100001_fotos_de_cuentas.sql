-- TASK-059: a photo for a person and a logo for a business, both optional.
--   * perfil_fotos: one row = that person has a photo (R2 u/<person>.jpg). Apart from profiles because the office reads
--     the names there and must not learn who has a photo. Read by the person and by the owner of its business.
--   * negocios.logo_at: R2 n/<business>.jpg, read by everybody in the business, set by its owner.
--   * foto_cuenta_autorizar / foto_cuenta_marcar: the photo Worker asks the first before it touches R2 and the second
--     after. Neither table can be written through the API.
--   * A photo whose owner goes (leaves the business, is removed or its account is purged) is queued for the daily drain
--     of the Worker (r2_por_borrar), which a database function cannot do by itself.

create table public.perfil_fotos (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  foto_at timestamptz not null default now()
);
alter table public.perfil_fotos enable row level security;
revoke all on public.perfil_fotos from public, anon, authenticated;
grant select on public.perfil_fotos to authenticated;
create policy "perfil_fotos lee" on public.perfil_fotos for select to authenticated using (
  user_id = (select auth.uid())
  or ((select public.is_owner())
      and exists (select 1 from public.profiles p where p.id = user_id and p.negocio_id = (select public.my_negocio())))
);
create trigger trg_auditoria after insert or update or delete on public.perfil_fotos
  for each row execute function public.auditoria_registrar();

alter table public.negocios add column logo_at timestamptz;

-- p_ruta: 'u' the caller's own photo, 'n' the logo of the business the caller owns. The key of R2, or no_autorizado.
create function public.foto_cuenta_autorizar(p_ruta text, p_id uuid) returns text
  language plpgsql stable security definer set search_path = '' as
$$
begin
  if coalesce(public.my_negocio() is not null
              and ((p_ruta = 'u' and p_id = auth.uid())
                   or (p_ruta = 'n' and p_id = public.my_negocio() and public.is_owner())), false) then
    return p_ruta || '/' || p_id || '.jpg';
  end if;
  raise exception 'no_autorizado' using errcode = '42501';
end;
$$;

create function public.foto_cuenta_marcar(p_ruta text, p_id uuid, p_puesta boolean) returns void
  language plpgsql security definer set search_path = '' as
$$
declare
  v_clave text := public.foto_cuenta_autorizar(p_ruta, p_id);
begin
  if p_puesta is null then raise exception 'foto_invalida'; end if;
  if p_ruta = 'n' then
    update public.negocios set logo_at = case when p_puesta then now() end where id = p_id;
  elsif p_puesta then
    insert into public.perfil_fotos (user_id) values (p_id) on conflict (user_id) do update set foto_at = now();
  else
    delete from public.perfil_fotos where user_id = p_id;
  end if;
  -- shortcut: a drain that read the key before this line would delete the new photo (once a day, within a second):
  -- the letter shows again and the person uploads it again; give each upload its own key if it ever matters.
  if p_puesta then delete from public.r2_por_borrar where clave = v_clave; end if;
end;
$$;
revoke execute on function public.foto_cuenta_autorizar(text, uuid), public.foto_cuenta_marcar(text, uuid, boolean) from public, anon;
grant execute on function public.foto_cuenta_autorizar(text, uuid), public.foto_cuenta_marcar(text, uuid, boolean) to authenticated;

-- The row goes, by any way: its file is queued.
create function public.foto_cuenta_borrada() returns trigger
  language plpgsql security definer set search_path = '' as
$$
begin
  insert into public.r2_por_borrar (clave, motivo)
    values (tg_argv[0] || '/' || (to_jsonb(old) ->> tg_argv[1]) || '.jpg', 'foto_de_cuenta')
    on conflict (clave) do nothing;
  return null;
end;
$$;
create trigger trg_foto_borrada after delete on public.perfil_fotos
  for each row execute function public.foto_cuenta_borrada('u', 'user_id');
create trigger trg_foto_borrada after delete on public.negocios
  for each row when (old.logo_at is not null) execute function public.foto_cuenta_borrada('n', 'id');

-- Who leaves a business, or is removed from it, takes the photo along: the next owner would see it without being asked.
create function public.perfil_foto_salida() returns trigger
  language plpgsql security definer set search_path = '' as
$$ begin delete from public.perfil_fotos where user_id = new.id; return null; end; $$;
create trigger trg_perfil_foto_salida after update of negocio_id on public.profiles
  for each row when (old.negocio_id is distinct from new.negocio_id) execute function public.perfil_foto_salida();
revoke execute on function public.foto_cuenta_borrada(), public.perfil_foto_salida() from public, anon, authenticated;

-- "Descargar mis datos" says since when there is a photo and a logo; the rest is 20261226100001 as it was.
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
                 'horario', p.horario, 'vacaciones', p.vacaciones, 'verificado_at', p.verificado_at,
                 'foto_at', (select f.foto_at from public.perfil_fotos f where f.user_id = p.id))
                 from public.profiles p where p.id = v_uid),
    'telefono', (select c.telefono from public.contactos c where c.user_id = v_uid),
    'documento', public.mi_identidad(),
    'negocio', (select jsonb_build_object('nombre', n.nombre, 'tipo', n.tipo, 'soy_dueno', n.owner_id = v_uid, 'logo_at', n.logo_at)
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
