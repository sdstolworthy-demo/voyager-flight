-- Demo data for the leaderboard. RESETS the board: it truncates `runs` first so it can be
-- re-run for a clean stream. Do not run it against an environment with real player runs.
truncate table public.runs restart identity;

-- Top pilots (named after Voyager people and places).
insert into public.runs (pilot, score, cause, survived_seconds, created_at) values
  ('SAGAN',      188, 'blackhole', 214.6, now() - interval '3 days'),
  ('STONE',      171, 'pulsar',    198.2, now() - interval '2 days 4 hours'),
  ('DRUYAN',     164, 'comet',     190.0, now() - interval '2 days'),
  ('GOLDRECORD', 152, 'pulsar',    181.4, now() - interval '1 day 20 hours'),
  ('PALEBLUDOT', 139, 'alien',     166.8, now() - interval '1 day 9 hours'),
  ('HELIOPAUSE', 127, 'blackhole', 158.1, now() - interval '1 day 2 hours'),
  ('LIGHTDAY',   118, 'asteroid',  149.5, now() - interval '20 hours'),
  ('TITAN',      104, 'alien',     133.0, now() - interval '14 hours'),
  ('IO',          96, 'comet',     127.7, now() - interval '9 hours'),
  ('DSN',         88, 'asteroid',  117.3, now() - interval '5 hours'),
  ('JPL',         79, 'pulsar',    108.9, now() - interval '3 hours'),
  ('KOHLHASE',    71, 'alien',      99.2, now() - interval '2 hours');

-- 150 shorter runs, about half named, with a fixed mix of causes:
-- asteroid 36%, alien 24%, black hole 16%, pulsar 14%, comet 10%.
insert into public.runs (pilot, score, cause, survived_seconds, created_at)
select
  case when n % 2 = 0 then (array['CADET', 'ROOKIE', 'ORBITER', 'NOVA', 'COMET KID', 'ASTRO', 'PROBE', 'RANGER'])[1 + n % 8] end,
  greatest(0, round(secs * 0.55))::int,
  case
    when n % 50 < 18 then 'asteroid'
    when n % 50 < 30 then 'alien'
    when n % 50 < 38 then 'blackhole'
    when n % 50 < 45 then 'pulsar'
    else 'comet'
  end,
  secs,
  now() - (n * interval '23 minutes')
from (
  select n, (8 + (n * 37) % 110)::real as secs
  from generate_series(1, 150) as n
) runs_to_make;
