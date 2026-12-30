-- TASK-057 A3 and A6. A3: inviting somebody to work in the business asks for the emailed code, like every other action
-- on people (20261209110001). A6: an account cannot fill the legal queue or the database.
do $$
declare
  f text;
  c record;
begin
  for c in select * from (values
    ('public.invitacion_crear(text, text)', E'raise exception ''rol_invalido''; end if;\n',
     E'raise exception ''rol_invalido''; end if;\n  if p_rol <> ''cliente'' then perform public.confirmacion_exigir(); end if;\n'),
    ('public.solicitud_datos_crear(text, text)', E'\n  v_vence := ',
     E'\n  perform pg_advisory_xact_lock(hashtextextended(''solicitudes_datos:'' || v_uid, 0));'
     || E'\n  if (select count(*) from public.solicitudes_datos where user_id = v_uid and estado <> ''respondida'') >= 10 then raise exception ''solicitudes_tope''; end if;\n  v_vence := '),
    ('public.crear_mi_perro(text, text, text, text, text, text)', E'\n  insert into public.perros (',
     E'\n  perform pg_advisory_xact_lock(hashtextextended(''mis_perros:'' || auth.uid(), 0));'
     || E'\n  if (select count(*) from public.perro_duenos d join public.perros p on p.id = d.perro_id where d.dueno_id = auth.uid() and d.rol = ''principal'' and p.activo) >= 20 then raise exception ''perros_tope''; end if;\n  insert into public.perros (')
  ) v(fn, antes, despues) loop
    f := pg_get_functiondef(c.fn::regprocedure);
    if (length(f) - length(replace(f, c.antes, ''))) <> length(c.antes) then raise exception '% changed: update this migration', c.fn; end if;
    execute replace(f, c.antes, c.despues);
  end loop;
end $$;

alter table public.profiles
  add constraint profiles_horario_tope check (octet_length(horario::text) <= 16384),
  add constraint profiles_vacaciones_tope check (octet_length(vacaciones::text) <= 16384);
alter table public.negocios add constraint negocios_zonas_tope check (octet_length(zonas::text) <= 16384);
