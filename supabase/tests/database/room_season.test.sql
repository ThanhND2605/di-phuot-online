-- Mỗi fixture được rollback; chỉ chạy trên DB local.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(18);

select col_type_is('public', 'rooms', 'season_id', 'text', 'season_id is text');
select col_not_null('public', 'rooms', 'season_id', 'season_id is required');
select is((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'create_room'), 1::bigint, 'exactly one create_room');
select hasnt_function('public', 'create_room', array['text'], 'old signature removed');
select has_function('public', 'create_room', array['text', 'text'], 'new signature exists');
select is_definer('public', 'create_room', array['text', 'text'], 'security definer retained');
select is((select proconfig from pg_proc where oid = to_regprocedure('public.create_room(text,text)')),
  array['search_path=""']::text[], 'empty search_path retained');
select function_privs_are('public', 'create_room', array['text', 'text'], 'anon', array[]::text[], 'anon cannot execute');
select function_privs_are('public', 'create_room', array['text', 'text'], 'authenticated', array['EXECUTE'], 'authenticated can execute');

insert into auth.users (id, is_anonymous) values ('30000000-0000-4000-8000-000000000001', true);
delete from public.rooms;
create temporary table season_results (label text primary key, room jsonb not null);
grant select, insert on season_results to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub":"30000000-0000-4000-8000-000000000001","role":"authenticated"}';
select lives_ok($$insert into season_results values ('chosen', to_jsonb(public.create_room('phuot', 'lua-chin')))$$, 'create with explicit season');
select is((select room->>'season_id' from season_results where label = 'chosen'), 'lua-chin', 'explicit season returned');
select lives_ok($$insert into season_results values ('default', to_jsonb(public.create_room('phuot')))$$, 'create without season');
select lives_ok($$insert into season_results values ('null', to_jsonb(public.create_room('phuot', null)))$$, 'create with null season');
select ok((select bool_and(room->>'season_id' = case
  when extract(month from now() at time zone 'Asia/Ho_Chi_Minh') <= 3 then 'hoa-dao'
  when extract(month from now() at time zone 'Asia/Ho_Chi_Minh') <= 6 then 'nuoc-do'
  when extract(month from now() at time zone 'Asia/Ho_Chi_Minh') <= 8 then 'he-lua-xanh'
  when extract(month from now() at time zone 'Asia/Ho_Chi_Minh') = 9 then 'lua-chin'
  when extract(month from now() at time zone 'Asia/Ho_Chi_Minh') <= 11 then 'tam-giac-mach'
  else 'hoa-cai' end) from season_results where label in ('default', 'null')), 'default season follows Vietnam month');
select throws_ok($$select public.create_room('phuot', 'winter')$$, 'P0001', 'invalid_season', 'invalid season rejected');
select throws_ok($$select public.create_room('phuot', '')$$, 'P0001', 'invalid_season', 'empty season rejected');
select is((public.get_room((select room->>'code' from season_results where label = 'chosen'))).season_id, 'lua-chin', 'get_room includes season');
select is((public.start_room((select room->>'code' from season_results where label = 'chosen'))).season_id, 'lua-chin', 'start_room preserves season');
reset role;
select * from finish();
rollback;
