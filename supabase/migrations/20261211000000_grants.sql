-- Explicit grants. Hosted projects whose migrations run through the GitHub integration do not
-- always pick up the default privileges, which left anon without SELECT on the demo tables.
grant usage on schema public to anon, authenticated, service_role;
grant select on public.incidents, public.steps to anon, authenticated;
grant all on public.incidents, public.steps to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function public.match_incidents(extensions.vector, int, float) to service_role, authenticated, anon;
