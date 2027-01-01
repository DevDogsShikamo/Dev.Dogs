-- New text version: the data policy tells of the optional photo of a person and of the logo of a business (TASK-059).
-- Data only, same pattern as 20261226100002.
update public.politicas set vigente = false where vigente;
insert into public.politicas (version, documentos) values ('2027-01-01-borrador', array['terminos', 'datos']);
