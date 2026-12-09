-- New text version: the data policy and the terms say that accepting covers the current version and future changes,
-- that every change is announced in the app at sign-in (a notice, no longer a gate: the portals stay open), that a new
-- purpose still needs a new authorization (Decreto 1377 de 2013 art. 5), and they describe the identity document of
-- 20261125100002_identidad_persona.sql and the legal log of 20261125100001_registro_legal.sql. Data only, same pattern
-- as 20261103110002_politica_verificacion.sql. "Entendido" on the notice records the new version (consentimiento_aceptar).
update public.politicas set vigente = false where vigente;
insert into public.politicas (version, documentos) values ('2026-11-26-borrador', array['terminos', 'datos']);
