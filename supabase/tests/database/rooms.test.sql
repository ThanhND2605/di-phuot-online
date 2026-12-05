-- Acceptance tests for docs/multiplayer-design.md §§1–2.
-- Intentionally red until the rooms migration exists. No schema stubs or skips.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(71);

-- Schema and table ACLs (catalog assertions also report missing objects).
select has_table('public', 'rooms', 'rooms exists');
select columns_are('public', 'rooms', array[
  'code', 'host_id', 'difficulty_id', 'seed', 'status', 'created_at', 'started_at', 'season_id'
], 'rooms has exactly the specified columns');
select col_type_is('public', 'rooms', 'code', 'text', 'code has the specified type');
select col_type_is('public', 'rooms', 'host_id', 'uuid', 'host_id has the specified type');
select col_type_is('public', 'rooms', 'difficulty_id', 'text', 'difficulty_id has the specified type');
select col_type_is('public', 'rooms', 'seed', 'integer', 'seed has the specified type');
select col_type_is('public', 'rooms', 'status', 'text', 'status has the specified type');
select col_type_is('public', 'rooms', 'created_at', 'timestamp with time zone', 'created_at has the specified type');
select col_type_is('public', 'rooms', 'started_at', 'timestamp with time zone', 'started_at has the specified type');
select col_is_pk('public', 'rooms', array['code'], 'code is the entire primary key');
select is((select relrowsecurity from pg_class
  where oid = to_regclass('public.rooms')), true, 'rooms has RLS enabled');
select is((select count(*) from pg_policies
  where schemaname = 'public' and tablename = 'rooms'), 0::bigint, 'rooms has no policies');
select table_privs_are('public', 'rooms', 'anon', array[]::text[], 'anon has no table privileges');
select table_privs_are('public', 'rooms', 'authenticated', array[]::text[], 'authenticated has no table privileges');

-- function_privs_are checks effective EXECUTE, including inherited PUBLIC grants.
select has_function('public', 'create_room', array['text', 'text'], 'create_room(text, text) exists');
select function_privs_are('public', 'create_room', array['text', 'text'], 'anon', array[]::text[], 'anon EXECUTE on create_room');
select function_privs_are('public', 'create_room', array['text', 'text'], 'authenticated', array['EXECUTE'], 'authenticated EXECUTE on create_room');
select is_definer('public', 'create_room', array['text', 'text'], 'create_room is security definer');
select is((select proconfig from pg_proc where oid = to_regprocedure('public.create_room(text, text)')), array['search_path=""']::text[], 'create_room has an empty search_path');
select has_function('public', 'get_room', array['text'], 'get_room(text) exists');
select function_privs_are('public', 'get_room', array['text'], 'anon', array[]::text[], 'anon EXECUTE on get_room');
select function_privs_are('public', 'get_room', array['text'], 'authenticated', array['EXECUTE'], 'authenticated EXECUTE on get_room');
select is_definer('public', 'get_room', array['text'], 'get_room is security definer');
select is((select proconfig from pg_proc where oid = to_regprocedure('public.get_room(text)')), array['search_path=""']::text[], 'get_room has an empty search_path');
select has_function('public', 'start_room', array['text'], 'start_room(text) exists');
select function_privs_are('public', 'start_room', array['text'], 'anon', array[]::text[], 'anon EXECUTE on start_room');
select function_privs_are('public', 'start_room', array['text'], 'authenticated', array['EXECUTE'], 'authenticated EXECUTE on start_room');
select is_definer('public', 'start_room', array['text'], 'start_room is security definer');
select is((select proconfig from pg_proc where oid = to_regprocedure('public.start_room(text)')), array['search_path=""']::text[], 'start_room has an empty search_path');

-- Synthetic users only; every fixture is rolled back. B is also an anonymous login.
insert into auth.users (id, is_anonymous) values
  ('10000000-0000-4000-8000-000000000001', true),
  ('10000000-0000-4000-8000-000000000002', true);
-- Isolate rate limits and cleanup from any pre-existing local test data.
delete from public.rooms;
create temporary table room_results (label text primary key, room jsonb not null);
grant select, insert on room_results to authenticated;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$select public.create_room('phuot')$$, '42501', null::text, 'anon cannot execute create_room');
select throws_ok($$select public.get_room('ABCDEF')$$, '42501', null::text, 'anon cannot execute get_room');
select throws_ok($$select public.start_room('ABCDEF')$$, '42501', null::text, 'anon cannot execute start_room');
reset role;

-- Match exact messages with throws_like; escape underscores (LIKE wildcards).
-- Authenticated role without sub must fail authentication in all three RPCs.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated"}';
select throws_like($$select public.create_room('phuot')$$, 'not\_authenticated');
select throws_like($$select public.get_room('ABCDEF')$$, 'not\_authenticated');
select throws_like($$select public.start_room('ABCDEF')$$, 'not\_authenticated');

-- create_room: validation, returned fields, five successes and a rejected sixth.
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_like($$select public.create_room('hard')$$, 'invalid\_difficulty');
select lives_ok($$insert into room_results values ('a1', to_jsonb(public.create_room('phuot')))$$, 'A creates room 1 successfully');
select lives_ok($$insert into room_results values ('a2', to_jsonb(public.create_room('phuot')))$$, 'A creates room 2 successfully');
select lives_ok($$insert into room_results values ('a3', to_jsonb(public.create_room('phuot')))$$, 'A creates room 3 successfully');
select lives_ok($$insert into room_results values ('a4', to_jsonb(public.create_room('phuot')))$$, 'A creates room 4 successfully');
select lives_ok($$insert into room_results values ('a5', to_jsonb(public.create_room('phuot')))$$, 'A creates room 5 successfully');
select is((select room->>'host_id' from room_results where label = 'a1'),
  '10000000-0000-4000-8000-000000000001', 'create_room uses auth.uid as host');
select is((select room->>'difficulty_id' from room_results where label = 'a1'), 'phuot', 'difficulty is phuot');
select is((select room->>'status' from room_results where label = 'a1'), 'lobby', 'new room is lobby');
select ok((select room ? 'started_at' and room->'started_at' = 'null'::jsonb from room_results where label = 'a1'), 'started_at is null');
select ok((select bool_and((room->>'code') ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$') from room_results where label like 'a%'), 'generated codes use the exact alphabet and length');
select ok((select bool_and((room->>'seed')::bigint between 0 and 2147483647) from room_results where label like 'a%'), 'generated seeds are in range');
select throws_like($$select public.create_room('phuot')$$, 'rate\_limited');

set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok($$insert into room_results values ('b1', to_jsonb(public.create_room('phuot')))$$, 'B can create while A is rate limited');
reset role;
-- Exactly one of A's five rooms is now older than an hour, but not expired.
update public.rooms set created_at = now() - interval '2 hours'
where code = (select room->>'code' from room_results where label = 'a5');
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
select lives_ok($$insert into room_results values ('a6', to_jsonb(public.create_room('phuot')))$$, 'room older than one hour does not count towards limit');
select throws_like($$select public.create_room('phuot')$$, 'rate\_limited');
reset role;

-- Expire A's room, then have B create: cleanup must cross host boundaries.
update public.rooms set created_at = now() - interval '25 hours'
where code = (select room->>'code' from room_results where label = 'a5');
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok($$select public.create_room('phuot')$$, 'B creates a room and triggers cleanup');
reset role;
select is((select count(*) from public.rooms where code =
  (select room->>'code' from room_results where label = 'a5')), 0::bigint, 'create_room deletes another user expired room');

-- Reserve a genuinely absent valid code, independent of generated random codes.
insert into room_results
select 'missing', jsonb_build_object('code', repeat(letter, 6))
from unnest(string_to_array('A B C D E F G H J K L M N P Q R S T U V W X Y Z 2 3 4 5 6 7 8 9', ' ')) as letters(letter)
where not exists (select 1 from public.rooms where code = repeat(letter, 6))
limit 1;
-- This row stays in the table: read/start must enforce expiry without cleanup.
update public.rooms set created_at = now() - interval '25 hours'
where code = (select room->>'code' from room_results where label = 'a4');

set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_like($$select public.get_room('abc')$$, 'invalid\_code');
select throws_like($$select public.get_room('ABCDE0')$$, 'invalid\_code');
select throws_like($$select public.get_room('abc234')$$, 'invalid\_code');
select ok(public.get_room((select room->>'code' from room_results where label = 'missing')) is null, 'get_room returns null for absent valid code');
select is(to_jsonb(public.get_room((select room->>'code' from room_results where label = 'a1'))),
  (select room from room_results where label = 'a1'), 'B can read A room via get_room');
select ok(public.get_room((select room->>'code' from room_results where label = 'a4')) is null, 'get_room hides expired room');

-- start_room: A starts once; save result to compare the retry timestamp exactly.
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
select lives_ok($$insert into room_results values ('started', to_jsonb(public.start_room(
  (select room->>'code' from room_results where label = 'a1'))))$$, 'host starts room');
select is((select room->>'status' from room_results where label = 'started'), 'riding', 'start_room changes status to riding');
select ok((select (room->>'started_at')::timestamptz is not null from room_results where label = 'started'), 'start_room sets started_at');
reset role;
-- now() is transaction-stable. Move the timestamp back so a broken retry that
-- overwrites it with now() cannot pass merely because both calls share BEGIN.
update public.rooms set started_at = now() - interval '1 minute'
where code = (select room->>'code' from room_results where label = 'a1');
insert into room_results select 'before_retry', to_jsonb(r) from public.rooms r
where code = (select room->>'code' from room_results where label = 'a1');
set local role authenticated;
select lives_ok($$insert into room_results values ('retry', to_jsonb(public.start_room(
  (select room->>'code' from room_results where label = 'a1'))))$$, 'host retry returns a row without error');
select is((select room from room_results where label = 'retry'),
  (select room from room_results where label = 'before_retry'), 'retry preserves the entire row including started_at');

set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';
select throws_like($$select public.start_room((select room->>'code' from room_results where label = 'a1'))$$, 'not\_host');
select throws_like($$select public.start_room((select room->>'code' from room_results where label = 'a2'))$$, 'not\_host');
select throws_like($$select public.start_room((select room->>'code' from room_results where label = 'missing'))$$, 'room\_not\_found');
-- Call as the host too, so expiry cannot be confused with the not_host check.
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_like($$select public.start_room((select room->>'code' from room_results where label = 'a4'))$$, 'room\_not\_found');
select throws_like($$select public.start_room('abc')$$, 'invalid\_code');
select throws_like($$select public.start_room('ABCDE0')$$, 'invalid\_code');
select throws_like($$select public.start_room('abc234')$$, 'invalid\_code');
reset role;

select * from finish();
rollback;
