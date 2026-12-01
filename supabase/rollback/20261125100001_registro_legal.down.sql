-- Inverse of 20261125100001_registro_legal.sql. Stops logging; keeps the table and its rows (legal proof is
-- never dropped by a rollback). Drop it by hand only after exporting it.
drop trigger if exists registro_legal_consentimientos on public.consentimientos;
drop trigger if exists registro_legal_aceptaciones on public.aceptaciones;
drop function if exists public.registro_legal_anotar();
