-- Run once in the project's SQL editor. The worker's scheduled job calls it (reads nothing).
create or replace function public.ping() returns timestamptz
  language sql stable set search_path = '' as 'select now()';
grant execute on function public.ping() to anon;
