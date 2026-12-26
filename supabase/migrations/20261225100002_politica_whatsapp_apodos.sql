-- New text version: the bot no longer keeps the client's phone and keeps the nicknames the team teaches it
-- (20261225100001_whatsapp_texto_libre.sql). Data only, same pattern as 20261222100002.
update public.politicas set vigente = false where vigente;
insert into public.politicas (version, documentos) values ('2026-12-25-borrador', array['terminos', 'datos']);
