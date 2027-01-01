-- New text version: the terms tell of the public page of a business and of the directory (TASK-060).
-- Data only, same pattern as 20270101100002.
update public.politicas set vigente = false where vigente;
insert into public.politicas (version, documentos) values ('2027-01-01b-borrador', array['terminos', 'datos']);
