-- Row rules, once per query. A policy that calls my_negocio(), is_owner()... directly runs that function, with the
-- queries inside it, for every row it checks; inside (select ...) Postgres runs it once per query. The meaning is the
-- same: none of these functions depends on the row. Measured on a local copy with 11 businesses of 100 dogs and a year
-- of walks: the week agenda of an owner 493 ms -> 2.5 ms, the dogs with their owners 1,922 ms -> 4.4 ms (that one grew
-- with every business of the platform, not only with one's own).
-- No rule changes: each policy is read from the catalog and written back with those calls wrapped.
do $$
declare
  p record;
  v_path  constant text := current_setting('search_path');
  v_suelta constant text := '(public\.(my_negocio|is_owner|is_office|has_finanzas|my_rol)|auth\.uid)\(\)';
begin
  perform set_config('search_path', '', true); -- the catalog then prints every name with its schema
  for p in select * from pg_catalog.pg_policies where schemaname = 'public' and concat(qual, with_check) ~ v_suelta loop
    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
         || coalesce(' using (' || regexp_replace(p.qual, v_suelta, '(select \1())', 'g') || ')', '')
         || coalesce(' with check (' || regexp_replace(p.with_check, v_suelta, '(select \1())', 'g') || ')', '');
  end loop;
  perform set_config('search_path', v_path, true);
end $$;
