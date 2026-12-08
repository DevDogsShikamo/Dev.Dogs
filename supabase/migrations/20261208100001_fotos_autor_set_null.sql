-- A walk photo outlives the account of the walker who took it (as walks, charges and reviews do since
-- 20261207140001): purging a walker no longer deletes the photos of the dogs he walked. The photo keeps its own
-- retention (expires_at, retener for an incident); only the link to the person becomes null. Every policy and RPC
-- compares subido_por = auth.uid(), which is false for null, so nobody gains access to an orphan photo.
alter table public.paseo_fotos alter column subido_por drop not null;
alter table public.paseo_fotos drop constraint paseo_fotos_subido_por_fkey,
  add constraint paseo_fotos_subido_por_fkey foreign key (subido_por) references public.profiles (id) on delete set null;
alter table public.paseo_foto_perros alter column subido_por drop not null;
alter table public.paseo_foto_perros drop constraint paseo_foto_perros_subido_por_fkey,
  add constraint paseo_foto_perros_subido_por_fkey foreign key (subido_por) references public.profiles (id) on delete set null;
