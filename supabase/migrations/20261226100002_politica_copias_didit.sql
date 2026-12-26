-- New text version: the data policy says that a daily encrypted copy of the database is kept 30 days (scripts/respaldo.mjs)
-- and names the company behind Didit and where it hosts the data. Data only, same pattern as 20261225100002.
update public.politicas set vigente = false where vigente;
insert into public.politicas (version, documentos) values ('2026-12-26-borrador', array['terminos', 'datos']);
