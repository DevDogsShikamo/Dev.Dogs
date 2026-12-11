-- New text version: the data policy describes what 20261208160001_auditoria.sql, 20261208170001_evidencia.sql and
-- the 20261209 batch added: the activity log, the sealed file of a deleted account, the emailed code before
-- delicate actions, the selfie (with express consent and a way out without it) before deleting a verified account,
-- and the internal risk signals. Data only, same pattern as 20261126100001_politica_cambios.sql.
update public.politicas set vigente = false where vigente;
insert into public.politicas (version, documentos) values ('2026-12-10-borrador', array['terminos', 'datos']);
