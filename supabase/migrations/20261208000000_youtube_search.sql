-- Only the server may read cached results or reserve a user's daily allowance.
create table public.youtube_search_cache (
  query text primary key,
  results jsonb not null,
  fetched_at timestamptz not null default now()
);
create table public.youtube_search_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  count int not null check (count >= 0),
  primary key (user_id, day)
);
alter table public.youtube_search_cache enable row level security;
alter table public.youtube_search_usage enable row level security;
revoke all on public.youtube_search_cache, public.youtube_search_usage from public, anon, authenticated;
grant all on public.youtube_search_cache, public.youtube_search_usage to service_role;

create function public.consume_youtube_search(p_user uuid, p_day date, p_limit int)
returns int
language plpgsql security definer set search_path = ''
as $$
declare used int;
begin
  if p_limit is null or p_limit <= 0 then return -1; end if;
  -- The conflict row lock makes concurrent reservations obey the same limit.
  insert into public.youtube_search_usage as usage (user_id, day, count)
  values (p_user, p_day, 1)
  on conflict (user_id, day) do update set count = usage.count + 1
  where usage.count < p_limit
  returning count into used;
  if used is null then return -1; end if;
  return p_limit - used;
end;
$$;

create function public.refund_youtube_search(p_user uuid, p_day date)
returns void
language sql security definer set search_path = ''
as $$
  update public.youtube_search_usage set count = greatest(count - 1, 0)
  where user_id = p_user and day = p_day;
$$;
revoke all on function public.consume_youtube_search(uuid, date, int) from public, anon, authenticated;
revoke all on function public.refund_youtube_search(uuid, date) from public, anon, authenticated;
grant execute on function public.consume_youtube_search(uuid, date, int) to service_role;
grant execute on function public.refund_youtube_search(uuid, date) to service_role;
