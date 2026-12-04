-- T19 P1B — nguồn: docs/passport-design.md §2.2
begin;

create table public.passport_stamps (
  user_id uuid not null default auth.uid(),
  network_id text not null,
  segment_id text not null,
  stop_id text not null,
  visited_at timestamptz not null,
  created_at timestamptz not null default now(),

  constraint passport_stamps_pkey
    primary key (user_id, network_id, segment_id, stop_id),
  constraint passport_stamps_user_fkey
    foreign key (user_id) references auth.users (id) on delete cascade,
  constraint passport_stamps_network_slug check (
    char_length(network_id) between 1 and 64
    and network_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  constraint passport_stamps_segment_slug check (
    char_length(segment_id) between 1 and 64
    and segment_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  constraint passport_stamps_stop_slug check (
    char_length(stop_id) between 1 and 64
    and stop_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  constraint passport_stamps_visited_finite check (isfinite(visited_at)),
  constraint passport_stamps_created_finite check (isfinite(created_at))
);

-- PK đã tạo B-tree bắt đầu bằng user_id, network_id, đủ cho truy vấn
-- toàn bộ hộ chiếu của mình hoặc lọc theo mạng đường. Chưa cần index phụ.

alter table public.passport_stamps enable row level security;

revoke all privileges on table public.passport_stamps
  from public, anon, authenticated;
grant select on table public.passport_stamps to authenticated;
grant insert (user_id, network_id, segment_id, stop_id, visited_at)
  on table public.passport_stamps to authenticated;

create policy passport_stamps_select_own
  on public.passport_stamps
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy passport_stamps_insert_own
  on public.passport_stamps
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

commit;
