-- Notifications for the independent walker (docs/sdd/TASK-030.md, D4: the independent has everything a company has
-- except employees). notificacion_crear wrote only for company businesses and the four read RPCs required is_office()
-- (rol empresa), which an independent walker (rol paseador, owner of his business) is not. Same bodies, rewritten from
-- the live definitions (like 20261013170001_s4b_switch.sql) so no later change to them is lost.
do $$
declare
  f regprocedure;
  d text;
  n text;
begin
  d := pg_get_functiondef('public.notificacion_crear(uuid, text, uuid, text, text)'::regprocedure);
  n := replace(d, ' and tipo = ''empresa''', '');
  if n = d then raise exception 'TASK-030: notificacion_crear no longer filters company businesses'; end if;
  execute n;

  foreach f in array array['public.notificaciones_mias(integer, timestamptz)'::regprocedure,
                           'public.notificaciones_sin_leer()'::regprocedure,
                           'public.notificacion_leer(uuid)'::regprocedure,
                           'public.notificaciones_leer_todas()'::regprocedure]
  loop
    d := pg_get_functiondef(f);
    n := replace(d, 'not public.is_office()', 'not (public.is_office() or public.is_owner())');
    if n = d then raise exception 'TASK-030: % no longer tests is_office()', f; end if;
    execute n;
  end loop;
end $$;
