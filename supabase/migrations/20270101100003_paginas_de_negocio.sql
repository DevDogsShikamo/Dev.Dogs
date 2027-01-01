-- TASK-060: a public page for each business that wants it, and a directory to explore them.
--   * negocio_paginas: what the owner writes for the page. Nothing is public until the owner publishes it, and only while
--     its account is enabled and the business said who it is (negocio_identidad, Ley 1480 art. 50).
--   * negocios_publicos / negocio_publico / foto_publica: all that a visitor without a session can read. They answer only for
--     published pages and never with the name, contact or document of a client, a walker or the office.
--   * servicios: a description and a photo (R2 s/<service>.jpg) for each service or product.

-- ---- 1. Services and products: description and photo -------------------------------------------------------
alter table public.servicios add column foto_at timestamptz,
  add constraint servicios_descripcion_tope check (char_length(descripcion) <= 300);
-- The mark of the photo is written only by foto_cuenta_marcar.
revoke insert, update on public.servicios from authenticated;
grant insert (id, negocio_id, tipo, nombre, descripcion, emoji, modelo_cobro, duracion_min, activo, config, created_at),
      update (id, negocio_id, tipo, nombre, descripcion, emoji, modelo_cobro, duracion_min, activo, config, created_at) on public.servicios to authenticated;

-- 20261013170001 plus the description; null (an app from before) leaves it as it was.
drop function public.servicio_guardar(uuid, text, text, integer, integer, text);
create function public.servicio_guardar(
  p_id uuid, p_nombre text, p_tipo text, p_duracion integer, p_precio integer, p_modelo text, p_descripcion text default null
) returns uuid
  language plpgsql security definer set search_path = '' as
$$
declare
  v_neg uuid := public.my_negocio();
  v_nombre text := trim(coalesce(p_nombre, ''));
  v_desc text := btrim(p_descripcion);
  v_mensual boolean := p_modelo = 'mensual';
  v_id uuid;
begin
  if auth.uid() is null or v_neg is null or not public.is_owner() then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if p_id is not null and not exists (select 1 from public.servicios where id = p_id and negocio_id = v_neg) then
    raise exception 'no_autorizado' using errcode = '42501';
  end if;
  if v_nombre = '' or length(v_nombre) > 120 then raise exception 'nombre_invalido'; end if;
  if p_modelo is null or p_modelo not in ('por_uso', 'mensual') then raise exception 'modelo_invalido'; end if;
  if p_precio is null or p_precio < 0 or p_duracion is null or p_duracion < 0 then raise exception 'precio_invalido'; end if;
  if char_length(v_desc) > 300 then raise exception 'descripcion_invalida'; end if;
  if p_id is null then
    insert into public.servicios (negocio_id, activo, nombre, tipo, duracion_min, modelo_cobro, descripcion)
      values (v_neg, true, v_nombre, p_tipo, p_duracion, p_modelo, v_desc) returning id into v_id;
  else
    update public.servicios set nombre = v_nombre, tipo = p_tipo, duracion_min = p_duracion, modelo_cobro = p_modelo,
           descripcion = coalesce(v_desc, descripcion)
      where id = p_id returning id into v_id;
  end if;
  insert into public.tarifas (servicio_id, negocio_id, precio, precio_mensual)
    values (v_id, v_neg, case when v_mensual then 0 else p_precio end, case when v_mensual then p_precio else 0 end)
    on conflict (servicio_id) do update set precio = excluded.precio, precio_mensual = excluded.precio_mensual;
  return v_id;
end;
$$;
revoke execute on function public.servicio_guardar(uuid, text, text, integer, integer, text, text) from public, anon;
grant execute on function public.servicio_guardar(uuid, text, text, integer, integer, text, text) to authenticated;

-- 20270101100001 plus 's': an active service or product of the business the caller owns.
create or replace function public.foto_cuenta_autorizar(p_ruta text, p_id uuid) returns text
  language plpgsql stable security definer set search_path = '' as
$$
begin
  if coalesce(public.my_negocio() is not null
              and ((p_ruta = 'u' and p_id = auth.uid())
                   or (p_ruta = 'n' and p_id = public.my_negocio() and public.is_owner())
                   or (p_ruta = 's' and public.is_owner()
                       and exists (select 1 from public.servicios s where s.id = p_id and s.negocio_id = public.my_negocio() and s.activo))), false) then
    return p_ruta || '/' || p_id || '.jpg';
  end if;
  raise exception 'no_autorizado' using errcode = '42501';
end;
$$;

create or replace function public.foto_cuenta_marcar(p_ruta text, p_id uuid, p_puesta boolean) returns void
  language plpgsql security definer set search_path = '' as
$$
declare
  v_clave text := public.foto_cuenta_autorizar(p_ruta, p_id);
begin
  if p_puesta is null then raise exception 'foto_invalida'; end if;
  if p_ruta = 'n' then
    update public.negocios set logo_at = case when p_puesta then now() end where id = p_id;
  elsif p_ruta = 's' then
    update public.servicios set foto_at = case when p_puesta then now() end where id = p_id;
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

-- A service that is removed (activo = false) or whose business goes takes its photo along.
create function public.servicio_foto_salida() returns trigger
  language plpgsql security definer set search_path = '' as
$$
begin
  insert into public.r2_por_borrar (clave, motivo) values ('s/' || old.id || '.jpg', 'foto_de_servicio') on conflict (clave) do nothing;
  new.foto_at := null;
  return new;
end;
$$;
revoke execute on function public.servicio_foto_salida() from public, anon, authenticated;
create trigger trg_foto_salida before update of activo on public.servicios
  for each row when (old.foto_at is not null and not new.activo) execute function public.servicio_foto_salida();
create trigger trg_foto_borrada after delete on public.servicios
  for each row when (old.foto_at is not null) execute function public.foto_cuenta_borrada('s', 'id');

-- ---- 2. The page ------------------------------------------------------------------------------------------
create table public.negocio_paginas (
  negocio_id   uuid primary key references public.negocios (id) on delete cascade,
  publicada    boolean not null default false,
  tema         text not null default 'margarita' check (tema in ('margarita')),
  titular      text not null default '' check (char_length(titular) <= 40),
  frase        text not null default '' check (char_length(frase) <= 60),
  presentacion text not null default '' check (char_length(presentacion) <= 600),
  ciudad       text not null default '' check (char_length(ciudad) <= 40),
  direccion    text not null default '' check (char_length(direccion) <= 120),
  whatsapp     text not null default '' check (whatsapp ~ '^([1-9][0-9]{7,14})?$'),
  instagram    text not null default '' check (instagram ~ '^[A-Za-z0-9._]{0,30}$'),
  updated_at   timestamptz not null default now()
);
alter table public.negocio_paginas enable row level security;
revoke all on public.negocio_paginas from public, anon, authenticated;
grant select on public.negocio_paginas to authenticated;
create policy "negocio_paginas lee" on public.negocio_paginas for select to authenticated using (
  negocio_id = (select public.my_negocio()) and (publicada or (select public.is_owner()))
);
create trigger trg_auditoria after insert or update or delete on public.negocio_paginas
  for each row execute function public.auditoria_registrar();

-- Lower case without accents: what the directory compares and what a link is made of.
create function public.plano(p text) returns text language sql immutable set search_path = '' as
$$ select translate(lower(coalesce(p, '')), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc') $$;

-- Saves the page of the caller's business and publishes it or takes it down; owner only. Returns its slug, which is made
-- from the name the first time it is published and never changes after: a link that was shared keeps working.
create function public.negocio_pagina_guardar(
  p_publicada boolean, p_titular text, p_frase text, p_presentacion text, p_ciudad text, p_direccion text, p_whatsapp text, p_instagram text
) returns text
  language plpgsql security definer set search_path = '' as
$$
declare
  v_neg  uuid := public.my_negocio();
  v_tel  text := regexp_replace(coalesce(p_whatsapp, ''), '[^0-9]', '', 'g');
  v_insta text := regexp_replace(btrim(coalesce(p_instagram, '')), '^(https?://)?(www\.)?instagram\.com/|^@|[/?].*$', '', 'gi');
  v_slug text;
  v_base text;
begin
  if auth.uid() is null or v_neg is null or not public.is_owner() then raise exception 'no_autorizado' using errcode = '42501'; end if;
  if p_publicada is null then raise exception 'pagina_invalida'; end if;
  if p_publicada and not exists (select 1 from public.negocio_identidad where negocio_id = v_neg) then raise exception 'negocio_sin_identidad'; end if;
  if v_tel ~ '^3[0-9]{9}$' then v_tel := '57' || v_tel; end if;
  if v_tel !~ '^([1-9][0-9]{7,14})?$' then raise exception 'whatsapp_invalido'; end if;
  if v_insta !~ '^[A-Za-z0-9._]{0,30}$' then raise exception 'instagram_invalido'; end if;
  if char_length(btrim(coalesce(p_titular, ''))) > 40 or char_length(btrim(coalesce(p_frase, ''))) > 60 or char_length(btrim(coalesce(p_presentacion, ''))) > 600
     or char_length(btrim(coalesce(p_ciudad, ''))) > 40 or char_length(btrim(coalesce(p_direccion, ''))) > 120 then
    raise exception 'texto_invalido';
  end if;

  insert into public.negocio_paginas as g (negocio_id, publicada, titular, frase, presentacion, ciudad, direccion, whatsapp, instagram)
    values (v_neg, p_publicada, btrim(coalesce(p_titular, '')), btrim(coalesce(p_frase, '')), btrim(coalesce(p_presentacion, '')),
            btrim(coalesce(p_ciudad, '')), btrim(coalesce(p_direccion, '')), v_tel, v_insta)
  on conflict (negocio_id) do update
    set publicada = excluded.publicada, titular = excluded.titular, frase = excluded.frase, presentacion = excluded.presentacion,
        ciudad = excluded.ciudad, direccion = excluded.direccion, whatsapp = excluded.whatsapp, instagram = excluded.instagram, updated_at = now();

  select slug into v_slug from public.negocios where id = v_neg for update;
  if p_publicada and v_slug is null then
    select coalesce(nullif(btrim(left(regexp_replace(public.plano(nombre), '[^a-z0-9]+', '-', 'g'), 40), '-'), ''), 'negocio')
      into v_base from public.negocios where id = v_neg;
    for i in 1..1000 loop
      begin
        update public.negocios set slug = v_base || case when i = 1 then '' else '-' || i end where id = v_neg returning slug into v_slug;
        exit;
      exception when unique_violation then null; -- another business has it: the next number
      end;
    end loop;
  end if;
  return v_slug;
end;
$$;
revoke execute on function public.plano(text) from public, anon, authenticated;
revoke execute on function public.negocio_pagina_guardar(boolean, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.negocio_pagina_guardar(boolean, text, text, text, text, text, text, text) to authenticated;

-- ---- 3. What a visitor reads ------------------------------------------------------------------------------
create function public.pagina_visible(p_negocio uuid) returns boolean
  language sql stable security definer set search_path = '' as
$$
  select exists (select 1 from public.negocio_paginas g join public.negocios n on n.id = g.negocio_id
                  where g.negocio_id = p_negocio and g.publicada and n.slug is not null and public.cuenta_habilitada(n.owner_id)
                    and not exists (select 1 from public.cuenta_eliminaciones e where e.user_id = n.owner_id)
                    and exists (select 1 from public.negocio_identidad i where i.negocio_id = n.id))
$$;

-- The public reviews of a business, or of all of them (null): the rule of 20261019110001 (from three on, only approved ones
-- whose author lets the name be seen) in one place, for the landing and for the page.
create function public.resenas_de(p_negocio uuid, p_max integer) returns jsonb
  language sql stable security definer set search_path = '' as
$$
  with pub as (
    select r.rating, r.texto, r.moderated_at, n.nombre as negocio,
           regexp_split_to_array(btrim(p.nombre), '\s+') as w
      from public.resenas r
      join public.negocios n on n.id = r.negocio_id
      join public.profiles p on p.id = r.autor_id
     where r.estado = 'aprobada' and r.publicar_nombre and (p_negocio is null or r.negocio_id = p_negocio)
  ), agg as (select count(*) as total, round(avg(rating), 1) as promedio from pub)
  select case when agg.total < 3 then jsonb_build_object('total', 0, 'promedio', null, 'items', '[]'::jsonb)
    else jsonb_build_object('total', agg.total, 'promedio', agg.promedio, 'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'autor', left(x.w[1], 40) || case when cardinality(x.w) > 1
                     then ' ' || upper(left(x.w[case when cardinality(x.w) >= 4 then 3 else 2 end], 1)) || '.' else '' end,
          'rating', x.rating, 'texto', x.texto, 'negocio', x.negocio,
          'fecha', to_char(x.moderated_at at time zone 'America/Bogota', 'YYYY-MM-DD')
        ) order by x.moderated_at desc nulls last), '[]'::jsonb)
        from (select * from pub order by moderated_at desc nulls last limit p_max) x))
    end
  from agg;
$$;
create or replace function public.resenas_publicas() returns jsonb
  language sql stable security definer set search_path = '' as
$$ select public.resenas_de(null, 6) $$;

-- The directory: published pages by name, eight at a time. p_busca looks in the name, the city, the areas and what it offers.
-- shortcut: it reads every published page on each call; give it a search column with an index past some thousands.
create function public.negocios_publicos(p_busca text default '', p_tipo text default '', p_desde integer default 0) returns jsonb
  language sql stable security definer set search_path = '' as
$$
  with pub as (
    select n.id, n.slug, n.nombre, n.logo_at, g.ciudad, g.frase,
           array(select distinct s.tipo from public.servicios s where s.negocio_id = n.id and s.activo order by 1) as tipos,
           public.plano(concat_ws(' ', n.nombre, g.ciudad, n.zonas::text,
             (select string_agg(s.nombre, ' ') from public.servicios s where s.negocio_id = n.id and s.activo))) as buscable
      from public.negocio_paginas g join public.negocios n on n.id = g.negocio_id
     where g.publicada and public.pagina_visible(n.id)
  ), f as (
    select * from pub
     where (coalesce(p_tipo, '') = '' or p_tipo = any (tipos))
       and position(public.plano(btrim(left(coalesce(p_busca, ''), 60))) in buscable) > 0
  )
  select jsonb_build_object('total', (select count(*) from f), 'items', coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'slug', x.slug, 'nombre', x.nombre, 'logo_at', x.logo_at, 'ciudad', x.ciudad,
             'frase', x.frase, 'tipos', to_jsonb(x.tipos), 'resenas', public.resenas_de(x.id, 0) - 'items') order by lower(x.nombre), x.id)
      from (select * from f order by lower(nombre), id limit 8 offset greatest(coalesce(p_desde, 0), 0)) x), '[]'::jsonb))
$$;

-- One page, or null when there is none to show. The legal identity goes without contact, and its number only if it is the NIT
-- of a company (nine digits from 800 000 000 on, and the check digit): the NIT of a person is the number of their ID card, and
-- the document of a person is never public.
create function public.negocio_publico(p_slug text) returns jsonb
  language sql stable security definer set search_path = '' as
$$
  select jsonb_build_object(
    'id', n.id, 'slug', n.slug, 'nombre', n.nombre, 'logo_at', n.logo_at, 'tema', g.tema,
    'titular', g.titular, 'frase', g.frase, 'presentacion', g.presentacion, 'ciudad', g.ciudad, 'direccion', g.direccion,
    'whatsapp', g.whatsapp, 'instagram', g.instagram, 'zonas', n.zonas,
    'servicios', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'tipo', s.tipo, 'nombre', s.nombre,
                    'descripcion', coalesce(s.descripcion, ''), 'minutos', coalesce(s.duracion_min, 0), 'mensual', s.modelo_cobro = 'mensual',
                    'precio', coalesce(case when s.modelo_cobro = 'mensual' then t.precio_mensual else t.precio end, 0), 'foto_at', s.foto_at)
                    order by lower(s.nombre), s.id)
                    from public.servicios s left join public.tarifas t on t.servicio_id = s.id
                   where s.negocio_id = n.id and s.activo), '[]'::jsonb),
    'resenas', public.resenas_de(n.id, 12),
    'politicas', coalesce((select p.secciones from public.negocio_politicas p where p.negocio_id = n.id and p.vigente), '[]'::jsonb),
    'legal', jsonb_build_object('razon_social', i.razon_social, 'nit',
      case when i.doc_tipo = 'NIT' and replace(i.doc_numero, '.', '') ~ '^[89][0-9]{8}-?[0-9]$' then i.doc_numero end))
    from public.negocios n
    join public.negocio_paginas g on g.negocio_id = n.id
    join public.negocio_identidad i on i.negocio_id = n.id
   where n.slug = p_slug and public.pagina_visible(n.id)
$$;

-- The key in R2 of a photo anybody may see: the logo and the products of a published page. null: there is none.
create function public.foto_publica(p_ruta text, p_id uuid) returns text
  language sql stable security definer set search_path = '' as
$$
  select case
    when p_ruta = 'n' and exists (select 1 from public.negocios n where n.id = p_id and n.logo_at is not null and public.pagina_visible(n.id))
      then 'n/' || p_id || '.jpg'
    when p_ruta = 's' and exists (select 1 from public.servicios s where s.id = p_id and s.activo and s.foto_at is not null and public.pagina_visible(s.negocio_id))
      then 's/' || p_id || '.jpg'
  end
$$;
revoke execute on function public.pagina_visible(uuid), public.resenas_de(uuid, integer) from public, anon, authenticated;
revoke execute on function public.negocios_publicos(text, text, integer), public.negocio_publico(text), public.foto_publica(text, uuid) from public;
grant execute on function public.negocios_publicos(text, text, integer), public.negocio_publico(text), public.foto_publica(text, uuid) to anon, authenticated;

-- "Descargar mis datos" brings the page too; the rest is 20270101100001 as it was.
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
    'pagina_publica', (select to_jsonb(g) - 'negocio_id' || jsonb_build_object('enlace', n.slug) from public.negocio_paginas g
                         join public.negocios n on n.id = g.negocio_id where n.owner_id = v_uid),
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
