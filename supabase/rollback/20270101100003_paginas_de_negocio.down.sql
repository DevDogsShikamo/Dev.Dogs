-- Undoes 20270101100003. What the owners wrote in negocio_paginas and the descriptions and photos of the services are lost
-- from the app (the column descripcion stays). The files s/ of R2 stay: delete them with wrangler.
-- Run again BEFORE this file: mis_datos_exportar() from 20270101100001; AFTER it: servicio_guardar() from 20261013170001, and
-- foto_cuenta_autorizar() / foto_cuenta_marcar() from 20270101100001 and resenas_publicas() from 20261019110001, as `create or replace`.
drop trigger trg_foto_salida on public.servicios;
drop trigger trg_foto_borrada on public.servicios;
drop function public.servicio_foto_salida(), public.foto_publica(text, uuid), public.negocio_publico(text), public.negocios_publicos(text, text, integer),
  public.negocio_pagina_guardar(boolean, text, text, text, text, text, text, text), public.servicio_guardar(uuid, text, text, integer, integer, text, text);
drop table public.negocio_paginas;
drop function public.pagina_visible(uuid), public.plano(text);
alter table public.servicios drop column foto_at, drop constraint servicios_descripcion_tope;
grant insert, update on public.servicios to authenticated;
