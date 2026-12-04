-- Acceptance tests for docs/passport-design.md §§2.1–2.2 (T19 P1A).
-- Intentionally red until P1B. Fixtures and all writes are rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(78);

select has_table('public', 'passport_stamps', 'passport_stamps exists');
select columns_are('public', 'passport_stamps', array[
  'user_id', 'network_id', 'segment_id', 'stop_id', 'visited_at', 'created_at'
], 'passport_stamps has exactly the six specified columns');
select col_type_is('public', 'passport_stamps', 'user_id', 'uuid', 'user_id has the specified type');
select col_not_null('public', 'passport_stamps', 'user_id', 'user_id is NOT NULL');
select col_type_is('public', 'passport_stamps', 'network_id', 'text', 'network_id has the specified type');
select col_not_null('public', 'passport_stamps', 'network_id', 'network_id is NOT NULL');
select col_type_is('public', 'passport_stamps', 'segment_id', 'text', 'segment_id has the specified type');
select col_not_null('public', 'passport_stamps', 'segment_id', 'segment_id is NOT NULL');
select col_type_is('public', 'passport_stamps', 'stop_id', 'text', 'stop_id has the specified type');
select col_not_null('public', 'passport_stamps', 'stop_id', 'stop_id is NOT NULL');
select col_type_is('public', 'passport_stamps', 'visited_at', 'timestamp with time zone', 'visited_at has the specified type');
select col_not_null('public', 'passport_stamps', 'visited_at', 'visited_at is NOT NULL');
select col_type_is('public', 'passport_stamps', 'created_at', 'timestamp with time zone', 'created_at has the specified type');
select col_not_null('public', 'passport_stamps', 'created_at', 'created_at is NOT NULL');
select col_default_is('public', 'passport_stamps', 'user_id', 'auth.uid()', 'user_id defaults to auth.uid()');
select col_default_is('public', 'passport_stamps', 'created_at', 'now()', 'created_at defaults to now()');
select col_is_pk('public', 'passport_stamps', array[
  'user_id', 'network_id', 'segment_id', 'stop_id'
], 'primary key is exactly (user_id, network_id, segment_id, stop_id)');
select is((select array_agg(a.attname::text order by k.ordinality)
  from pg_constraint c
  cross join lateral unnest(c.conkey) with ordinality k(attnum, ordinality)
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
  where c.conrelid = to_regclass('public.passport_stamps') and c.contype = 'f'),
  array['user_id']::text[], 'the only FK source column is user_id');
select is((select c.confrelid::regclass::text || ':' || a.attname::text || ':' || c.confdeltype::text
  from pg_constraint c
  join pg_attribute a on a.attrelid = c.confrelid and a.attnum = c.confkey[1]
  where c.conrelid = to_regclass('public.passport_stamps') and c.contype = 'f'),
  'auth.users:id:c', 'FK references auth.users(id) ON DELETE CASCADE');
select ok((select i.indisvalid and i.indisunique and am.amname = 'btree'
    and array(select a.attname::text
      from unnest(i.indkey) with ordinality k(attnum, ordinality)
      join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
      order by k.ordinality) = array['user_id', 'network_id', 'segment_id', 'stop_id']::text[]
  from pg_index i
  join pg_class idx on idx.oid = i.indexrelid
  join pg_am am on am.oid = idx.relam
  where i.indrelid = to_regclass('public.passport_stamps') and i.indisprimary),
  'primary key has a valid unique B-tree index in the specified column order');
select is((select relrowsecurity from pg_class
  where oid = to_regclass('public.passport_stamps')), true, 'RLS is enabled');
-- Anchor negative catalog assertions to the relation: missing schema must fail.
select is((select array(select p.cmd || ':' || array_to_string(p.roles, ',')
    from pg_policies p where p.schemaname = 'public' and p.tablename = r.relname
    order by p.cmd)
  from pg_class r where r.oid = to_regclass('public.passport_stamps')),
  array['INSERT:authenticated', 'SELECT:authenticated']::text[],
  'exactly two policies: INSERT and SELECT for authenticated; no UPDATE/DELETE/ALL');
select table_privs_are('public', 'passport_stamps', 'anon', array[]::text[], 'anon has no table privileges');
select table_privs_are('public', 'passport_stamps', 'authenticated', array['SELECT'],
  'authenticated has only table SELECT; no table INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER');
select is((select array(select a.attname::text from pg_attribute a
    where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
      and has_column_privilege('authenticated', r.oid, a.attnum, 'INSERT') order by a.attnum)
  from pg_class r where r.oid = to_regclass('public.passport_stamps')),
  array['user_id', 'network_id', 'segment_id', 'stop_id', 'visited_at']::text[],
  'authenticated effective column INSERT is exactly the five client columns, excluding created_at');
select is((select array(select a.attname::text || ':' || v.privilege
    from pg_attribute a cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) v(privilege)
    where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
      and has_column_privilege('anon', r.oid, a.attnum, v.privilege)
    order by a.attnum, v.privilege)
  from pg_class r where r.oid = to_regclass('public.passport_stamps')),
  array[]::text[], 'anon has no effective column privileges, including PUBLIC grants');
select is((select array(select a.attname::text || ':' || v.privilege
    from pg_attribute a cross join (values ('UPDATE'), ('REFERENCES')) v(privilege)
    where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
      and has_column_privilege('authenticated', r.oid, a.attnum, v.privilege)
    order by a.attnum, v.privilege)
  from pg_class r where r.oid = to_regclass('public.passport_stamps')),
  array[]::text[], 'authenticated has no effective column UPDATE or REFERENCES');

-- Create real Auth fixtures as postgres before switching to application roles.
set local role postgres;
insert into auth.users (id, is_anonymous) values
  ('19000000-0000-4000-8000-000000000001', true),
  ('19000000-0000-4000-8000-000000000002', true);

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$select * from public.passport_stamps$$, '42501', null::text, 'anon SELECT is denied');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('ha-giang', 'lung-cu-cot-co', 'cot-co-lung-cu', '2026-12-01T01:00:00Z')$$,
  '42501', null::text, 'anon INSERT is denied');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"19000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}';
select lives_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('ha-giang', 'lung-cu-cot-co', 'cot-co-lung-cu', '2026-12-01T01:00:00Z')$$,
  'A (anonymous Auth login) inserts without user_id or created_at');
select is((select user_id from public.passport_stamps
  where network_id = 'ha-giang' and segment_id = 'lung-cu-cot-co' and stop_id = 'cot-co-lung-cu'),
  '19000000-0000-4000-8000-000000000001'::uuid, 'omitted user_id is A');
select is((select created_at from public.passport_stamps
  where network_id = 'ha-giang' and segment_id = 'lung-cu-cot-co' and stop_id = 'cot-co-lung-cu'),
  now(), 'created_at is non-null and equals the server transaction timestamp');
select throws_ok($$insert into public.passport_stamps (user_id, network_id, segment_id, stop_id, visited_at)
  values ('19000000-0000-4000-8000-000000000002', 'ha-giang', 'lung-cu-cot-co', 'forged', now())$$,
  '42501', null::text, 'A cannot forge B user_id (RLS)');

set local request.jwt.claims = '{"role":"authenticated"}';
-- Verified against the approved SQL: without sub, auth.uid() is NULL and
-- INSERT RLS WITH CHECK rejects the row (42501) before NOT NULL is checked.
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('ha-giang', 'lung-cu-cot-co', 'no-sub', now())$$,
  '42501', null::text, 'authenticated without sub is rejected by INSERT RLS');
set local request.jwt.claims = '{"sub":"19000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}';
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at, created_at)
  values ('ha-giang', 'lung-cu-cot-co', 'client-created', now(), now())$$,
  '42501', null::text, 'A cannot INSERT created_at (column ACL)');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('ha-giang', 'lung-cu-cot-co', 'cot-co-lung-cu', '2026-12-02T02:00:00Z')$$,
  '23505', null::text, 'ordinary duplicate INSERT fails with unique_violation');
select lives_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('ha-giang', 'lung-cu-cot-co', 'cot-co-lung-cu', '2026-12-02T02:00:00Z')
  on conflict (user_id, network_id, segment_id, stop_id) do nothing$$,
  'duplicate INSERT ON CONFLICT DO NOTHING succeeds');
select is((select count(*) from public.passport_stamps
  where network_id = 'ha-giang' and segment_id = 'lung-cu-cot-co' and stop_id = 'cot-co-lung-cu'),
  1::bigint, 'conflict-ignore leaves exactly one stamp');
select is((select visited_at from public.passport_stamps
  where network_id = 'ha-giang' and segment_id = 'lung-cu-cot-co' and stop_id = 'cot-co-lung-cu'),
  '2026-12-01T01:00:00Z'::timestamptz, 'conflict-ignore preserves the first received visited_at');
select throws_ok($$update public.passport_stamps set visited_at = '2026-12-03T03:00:00Z'
  where user_id = '19000000-0000-4000-8000-000000000001'$$,
  '42501', null::text, 'A cannot UPDATE own stamp');
select throws_ok($$delete from public.passport_stamps
  where user_id = '19000000-0000-4000-8000-000000000001'$$,
  '42501', null::text, 'A cannot DELETE own stamp');
select results_eq($$select user_id, network_id, segment_id, stop_id, visited_at, created_at
  from public.passport_stamps order by network_id, segment_id, stop_id$$,
  $$values ('19000000-0000-4000-8000-000000000001'::uuid, 'ha-giang'::text,
    'lung-cu-cot-co'::text, 'cot-co-lung-cu'::text, '2026-12-01T01:00:00Z'::timestamptz, now())$$,
  'denied UPDATE/DELETE leave the entire original row unchanged');

-- The same content key belongs independently to each user.
set local request.jwt.claims = '{"sub":"19000000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":true}';
select lives_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('ha-giang', 'lung-cu-cot-co', 'cot-co-lung-cu', '2026-12-02T02:00:00Z')$$,
  'B inserts the same content key as A');
select results_eq($$select user_id, visited_at from public.passport_stamps$$,
  $$values ('19000000-0000-4000-8000-000000000002'::uuid, '2026-12-02T02:00:00Z'::timestamptz)$$,
  'B SELECT sees only B stamp');
set local request.jwt.claims = '{"sub":"19000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}';
select results_eq($$select user_id, visited_at from public.passport_stamps$$,
  $$values ('19000000-0000-4000-8000-000000000001'::uuid, '2026-12-01T01:00:00Z'::timestamptz)$$,
  'A SELECT sees only A stamp');
select is((select count(*) from public.passport_stamps
  where user_id = '19000000-0000-4000-8000-000000000002'),
  0::bigint, 'A explicit SELECT for B returns zero rows');

-- No content FK and no visited_at <= created_at restriction: unknown slugs,
-- offline history and a finite future client clock are all permitted.
select lives_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values (repeat('a', 64), repeat('b', 64), repeat('c', 64), '2000-01-01T00:00:00Z')$$,
  'all three slug columns accept exactly 64 characters and offline history');
select lives_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('network-19', 'lung-cu-cot-co', 'stop-123', '2100-01-01T00:00:00Z')$$,
  'slug columns accept numbers/hyphens and finite future visited_at');

-- Invalid network_id; the other two slug values remain valid.
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('', 'valid', 'valid', now())$$,
  '23514', null::text, 'network_id rejects empty');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values (repeat('a', 65), 'valid', 'valid', now())$$,
  '23514', null::text, 'network_id rejects 65 characters');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('Upper', 'valid', 'valid', now())$$,
  '23514', null::text, 'network_id rejects uppercase');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('has space', 'valid', 'valid', now())$$,
  '23514', null::text, 'network_id rejects space');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('-leading', 'valid', 'valid', now())$$,
  '23514', null::text, 'network_id rejects leading hyphen');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('trailing-', 'valid', 'valid', now())$$,
  '23514', null::text, 'network_id rejects trailing hyphen');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('two--hyphens', 'valid', 'valid', now())$$,
  '23514', null::text, 'network_id rejects consecutive hyphens');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('hà-giang', 'valid', 'valid', now())$$,
  '23514', null::text, 'network_id rejects Vietnamese diacritics');

-- Invalid segment_id; the other two slug values remain valid.
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', '', 'valid', now())$$,
  '23514', null::text, 'segment_id rejects empty');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', repeat('a', 65), 'valid', now())$$,
  '23514', null::text, 'segment_id rejects 65 characters');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', 'Upper', 'valid', now())$$,
  '23514', null::text, 'segment_id rejects uppercase');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', 'has space', 'valid', now())$$,
  '23514', null::text, 'segment_id rejects space');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', '-leading', 'valid', now())$$,
  '23514', null::text, 'segment_id rejects leading hyphen');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', 'trailing-', 'valid', now())$$,
  '23514', null::text, 'segment_id rejects trailing hyphen');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', 'two--hyphens', 'valid', now())$$,
  '23514', null::text, 'segment_id rejects consecutive hyphens');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', 'hà-giang', 'valid', now())$$,
  '23514', null::text, 'segment_id rejects Vietnamese diacritics');

-- Invalid stop_id; the other two slug values remain valid.
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', 'valid', '', now())$$,
  '23514', null::text, 'stop_id rejects empty');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', 'valid', repeat('a', 65), now())$$,
  '23514', null::text, 'stop_id rejects 65 characters');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', 'valid', 'Upper', now())$$,
  '23514', null::text, 'stop_id rejects uppercase');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', 'valid', 'has space', now())$$,
  '23514', null::text, 'stop_id rejects space');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', 'valid', '-leading', now())$$,
  '23514', null::text, 'stop_id rejects leading hyphen');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', 'valid', 'trailing-', now())$$,
  '23514', null::text, 'stop_id rejects trailing hyphen');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', 'valid', 'two--hyphens', now())$$,
  '23514', null::text, 'stop_id rejects consecutive hyphens');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('valid', 'valid', 'hà-giang', now())$$,
  '23514', null::text, 'stop_id rejects Vietnamese diacritics');

select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('ha-giang', 'lung-cu-cot-co', 'infinite', 'infinity')$$,
  '23514', null::text, 'visited_at rejects infinity');
select throws_ok($$insert into public.passport_stamps (network_id, segment_id, stop_id, visited_at)
  values ('ha-giang', 'lung-cu-cot-co', 'negative-infinite', '-infinity')$$,
  '23514', null::text, 'visited_at rejects negative infinity');
reset role;

-- Check physical rows as postgres too: RLS must not hide a broken cascade.
set local role postgres;
select is((select count(*) from public.passport_stamps
  where user_id = '19000000-0000-4000-8000-000000000001'),
  3::bigint, 'A has three persisted stamps before cascade');
select is((select count(*) from public.passport_stamps
  where user_id = '19000000-0000-4000-8000-000000000002'),
  1::bigint, 'B has one persisted stamp before cascade');
delete from auth.users where id = '19000000-0000-4000-8000-000000000001';
select is((select count(*) from public.passport_stamps
  where user_id = '19000000-0000-4000-8000-000000000001'),
  0::bigint, 'deleting Auth user A cascades to every A stamp');
select results_eq($$select user_id, network_id, segment_id, stop_id, visited_at, created_at
  from public.passport_stamps where user_id = '19000000-0000-4000-8000-000000000002'$$,
  $$values ('19000000-0000-4000-8000-000000000002'::uuid, 'ha-giang'::text,
    'lung-cu-cot-co'::text, 'cot-co-lung-cu'::text, '2026-12-02T02:00:00Z'::timestamptz, now())$$,
  'deleting A preserves the entire B stamp');
reset role;

select * from finish();
rollback;
