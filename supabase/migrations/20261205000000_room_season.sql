-- Lưu mùa của phòng để mọi thành viên dùng cùng mùa, kể cả khi vào lại.
alter table public.rooms add column season_id text;

-- Dữ liệu cũ lấy mùa lúc tạo theo giờ Việt Nam, không phụ thuộc timezone phiên SQL.
update public.rooms set season_id = case
    when extract(month from created_at at time zone 'Asia/Ho_Chi_Minh') <= 3 then 'hoa-dao'
    when extract(month from created_at at time zone 'Asia/Ho_Chi_Minh') <= 6 then 'nuoc-do'
    when extract(month from created_at at time zone 'Asia/Ho_Chi_Minh') <= 8 then 'he-lua-xanh'
    when extract(month from created_at at time zone 'Asia/Ho_Chi_Minh') = 9 then 'lua-chin'
    when extract(month from created_at at time zone 'Asia/Ho_Chi_Minh') <= 11 then 'tam-giac-mach'
    else 'hoa-cai'
  end;
alter table public.rooms alter column season_id set not null;
alter table public.rooms add constraint rooms_season_id_check check (season_id in ('hoa-dao', 'nuoc-do', 'he-lua-xanh', 'lua-chin', 'tam-giac-mach', 'hoa-cai'));

-- Xóa chữ ký cũ để PostgREST không gặp hai overload có tham số mặc định.
drop function public.create_room(text);

create function public.create_room(p_difficulty text, p_season text default null)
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
  v_season text;
begin
  if v_host is null then
    raise exception 'not_authenticated';
  end if;
  if p_difficulty is null or p_difficulty not in ('relaxed', 'phuot', 'real') then
    raise exception 'invalid_difficulty';
  end if;

  if p_season is not null and p_season not in ('hoa-dao', 'nuoc-do', 'he-lua-xanh', 'lua-chin', 'tam-giac-mach', 'hoa-cai') then
    raise exception 'invalid_season';
  end if;
  v_season := coalesce(p_season, case
    when extract(month from pg_catalog.now() at time zone 'Asia/Ho_Chi_Minh') <= 3 then 'hoa-dao'
    when extract(month from pg_catalog.now() at time zone 'Asia/Ho_Chi_Minh') <= 6 then 'nuoc-do'
    when extract(month from pg_catalog.now() at time zone 'Asia/Ho_Chi_Minh') <= 8 then 'he-lua-xanh'
    when extract(month from pg_catalog.now() at time zone 'Asia/Ho_Chi_Minh') = 9 then 'lua-chin'
    when extract(month from pg_catalog.now() at time zone 'Asia/Ho_Chi_Minh') <= 11 then 'tam-giac-mach'
    else 'hoa-cai'
  end);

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

    insert into public.rooms (code, host_id, difficulty_id, seed, season_id)
    values (v_code, v_host, p_difficulty, v_seed, v_season)
    on conflict (code) do nothing
    returning * into v_room;
    if found then
      return v_room;
    end if;
  end loop;
  raise exception 'room_code_exhausted';
end;
$$;

-- Quyền thực thi phải được đặt lại trên chữ ký mới.
revoke all on function public.create_room(text, text) from public, anon;
grant execute on function public.create_room(text, text) to authenticated;
