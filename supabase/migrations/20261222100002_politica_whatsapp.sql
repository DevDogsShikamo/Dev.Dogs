-- New text version: the data policy describes the WhatsApp bot (20261222100001_whatsapp.sql): what it reads, what it
-- keeps (no message text), for how long, and Meta as the carrier. Data only, same pattern as 20261210100001.
update public.politicas set vigente = false where vigente;
insert into public.politicas (version, documentos) values ('2026-12-22-borrador', array['terminos', 'datos']);
