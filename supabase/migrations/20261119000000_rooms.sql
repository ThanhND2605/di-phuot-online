create extension if not exists pgcrypto with schema extensions;

create table public.rooms (
  code text primary key check (code ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$'),
  host_id uuid not null references auth.users(id) on delete cascade,
  difficulty_id text not null check (difficulty_id in ('relaxed', 'phuot', 'real')),
  seed integer not null check (seed between 0 and 2147483647),
  status text not null default 'lobby' check (status in ('lobby', 'riding')),
  created_at timestamptz not null default pg_catalog.now(),
  started_at timestamptz
);

create index rooms_host_created_at_idx on public.rooms (host_id, created_at);

-- RPCs are the only client entry points: even a signed-in client must not list rooms.
alter table public.rooms enable row level security;
revoke all on table public.rooms from public, anon, authenticated;

create function public.create_room(p_difficulty text)
returns public.rooms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_host pg_catalog.uuid := auth.uid();
  v_room public.rooms;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes pg_catalog.bytea;
  v_seed_bytes pg_catalog.bytea;
  v_code text;
  v_seed integer;
begin
  if v_host is null then
    raise exception 'not_authenticated';
  end if;
  if p_difficulty is null or p_difficulty not in ('relaxed', 'phuot', 'real') then
    raise exception 'invalid_difficulty';
  end if;

  -- Serialize each host's count + insert so concurrent requests cannot bypass the limit.
  -- The namespace avoids coupling to other advisory-lock users; hash collisions only delay callers.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('public.create_room:' || v_host::text, 0)
  );
  if (select pg_catalog.count(*) from public.rooms as r
      where r.host_id = v_host
        and r.created_at > pg_catalog.now() - interval '1 hour') >= 5 then
    raise exception 'rate_limited';
  end if;

  delete from public.rooms as r
  where r.created_at < pg_catalog.now() - interval '24 hours';

  for attempt in 1..10 loop
    v_bytes := extensions.gen_random_bytes(6);
    v_code := '';
    for i in 0..5 loop
      -- 256 is divisible by 32, so modulo preserves a uniform alphabet distribution.
      v_code := v_code || pg_catalog.substr(
        v_alphabet, (pg_catalog.get_byte(v_bytes, i) % 32) + 1, 1
      );
    end loop;
    v_seed_bytes := extensions.gen_random_bytes(4);
    -- Discard one bit to obtain all 31-bit seeds uniformly without integer overflow.
    v_seed := (pg_catalog.get_byte(v_seed_bytes, 0) & 127) * 16777216
      + pg_catalog.get_byte(v_seed_bytes, 1) * 65536
      + pg_catalog.get_byte(v_seed_bytes, 2) * 256
      + pg_catalog.get_byte(v_seed_bytes, 3);

    insert into public.rooms (code, host_id, difficulty_id, seed)
    values (v_code, v_host, p_difficulty, v_seed)
    on conflict (code) do nothing
    returning * into v_room;
    if found then
      return v_room;
    end if;
  end loop;
  raise exception 'room_code_exhausted';
end;
$$;

create function public.get_room(p_code text)
returns public.rooms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if p_code is null or p_code !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$' then
    raise exception 'invalid_code';
  end if;

  select r.* into v_room from public.rooms as r
  where r.code = p_code
    and r.created_at >= pg_catalog.now() - interval '24 hours';
  if not found then
    return null;
  end if;
  return v_room;
end;
$$;

create function public.start_room(p_code text)
returns public.rooms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_host pg_catalog.uuid := auth.uid();
  v_room public.rooms;
begin
  if v_host is null then
    raise exception 'not_authenticated';
  end if;
  if p_code is null or p_code !~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$' then
    raise exception 'invalid_code';
  end if;

  -- Keep concurrent starts on the same row from replacing the first start timestamp.
  select r.* into v_room from public.rooms as r
  where r.code = p_code
    and r.created_at >= pg_catalog.now() - interval '24 hours'
  for update;
  if not found then
    raise exception 'room_not_found';
  end if;
  if v_room.host_id <> v_host then
    raise exception 'not_host';
  end if;
  if v_room.status = 'riding' then
    return v_room;
  end if;

  update public.rooms as r
  set status = 'riding', started_at = pg_catalog.now()
  where r.code = p_code
  returning r.* into v_room;
  return v_room;
end;
$$;

-- Supabase default privileges may grant EXECUTE at creation, so revoke explicitly afterwards.
revoke all on function public.create_room(text) from public, anon;
revoke all on function public.get_room(text) from public, anon;
revoke all on function public.start_room(text) from public, anon;
grant execute on function public.create_room(text) to authenticated;
grant execute on function public.get_room(text) to authenticated;
grant execute on function public.start_room(text) to authenticated;
