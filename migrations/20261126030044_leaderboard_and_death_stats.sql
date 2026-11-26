-- One row per finished run. Anonymous players (publishable key) may only INSERT;
-- all reads go through the leaderboard() function, so raw rows are never exposed.
create table public.runs (
  id bigint generated always as identity primary key,
  -- Null pilot = player skipped the name prompt: counts toward death stats, not the top 10.
  pilot text check (pilot ~ '^[A-Z0-9 ]{1,10}$'),
  score integer not null check (score >= 0),
  cause text not null check (cause in ('asteroid', 'alien', 'comet', 'blackhole', 'pulsar')),
  survived_seconds real not null check (survived_seconds > 0 and survived_seconds <= 3600),
  created_at timestamptz not null default now(),
  -- Records arrive at roughly one a second plus scripted bursts; anything faster is forged.
  constraint plausible_score check (score <= survived_seconds * 2 + 60)
);

create index runs_top_scores on public.runs (score desc, created_at) where pilot is not null;

alter table public.runs enable row level security;

create policy runs_insert_anyone on public.runs
  for insert to anon, authenticated
  with check (true);

revoke all on public.runs from anon, authenticated;
grant insert (pilot, score, cause, survived_seconds) on public.runs to anon, authenticated;

-- Top 10 named runs plus the share of all deaths per hazard, in one round trip.
create function public.leaderboard()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'top', coalesce((
      select json_agg(t)
      from (
        select pilot, score, created_at
        from runs
        where pilot is not null
        order by score desc, created_at asc
        limit 10
      ) t
    ), '[]'::json),
    'deaths', coalesce((
      select json_agg(d order by d.deaths desc)
      from (
        select cause,
               count(*)::int as deaths,
               round(100.0 * count(*) / sum(count(*)) over (), 1)::float as percent
        from runs
        group by cause
      ) d
    ), '[]'::json),
    'total_runs', (select count(*)::int from runs)
  );
$$;

revoke all on function public.leaderboard() from public;
grant execute on function public.leaderboard() to anon, authenticated;
