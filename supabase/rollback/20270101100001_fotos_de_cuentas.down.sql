-- Undoes 20270101100001. The files u/ and n/ of R2 stay: delete them with wrangler, nobody is served them any more.
-- mis_datos_exportar() goes back by running 20261226100001_mis_datos_completo.sql again, BEFORE this file.
drop trigger trg_perfil_foto_salida on public.profiles;
drop trigger trg_foto_borrada on public.negocios;
drop table public.perfil_fotos;
alter table public.negocios drop column logo_at;
drop function public.foto_cuenta_marcar(text, uuid, boolean), public.foto_cuenta_autorizar(text, uuid), public.foto_cuenta_borrada(), public.perfil_foto_salida();
