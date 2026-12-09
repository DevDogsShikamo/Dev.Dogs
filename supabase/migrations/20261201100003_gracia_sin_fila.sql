-- mi_verificacion (20261201100002) cross-joined the single verificacion_gracia row: deleting that row instead of
-- updating it made the function return null, SupaAuthForm fails closed on that, and nobody could log in. Without the
-- row there is simply no grace period.
create or replace function public.mi_verificacion() returns jsonb
  language sql stable security definer set search_path = '' as
$$
  select jsonb_build_object(
           'estado', coalesce(i.didit_estado, 'sin_documento'),
           'gracia_hasta', case when coalesce(i.didit_estado, '') <> 'aprobado' and u.created_at < g.corte and now() < g.limite
                                then g.limite end)
    from auth.users u
    left join public.verificacion_gracia g on true
    left join public.identidad_personas i on i.user_id = u.id
   where u.id = auth.uid();
$$;
