-- Supabase/Postgres schema for Real-Time Quiz System
-- Run in Supabase SQL editor or via `supabase db push`

create extension if not exists "uuid-ossp";
create extension if not exists pgcrypto;

-- ENUMS
do $$ begin
  create type question_type as enum ('mcq', 'multi', 'word_cloud', 'open_text', 'rating');
exception when duplicate_object then null; end $$;

-- TABLES
create table if not exists public.sessions (
  id uuid primary key default uuid_generate_v4(),
  host_id uuid not null, -- references auth.users(id) implicitly via RLS usage
  join_code text not null unique,
  is_ended boolean not null default false,
  created_at timestamptz not null default now(),
  live_question_id uuid null,
  title text null
);

create table if not exists public.participants (
  id uuid primary key default uuid_generate_v4(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  nickname text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.questions (
  id uuid primary key default uuid_generate_v4(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  kind question_type not null,
  prompt text not null,
  created_at timestamptz not null default now(),
  base_points int not null default 100,
  speed_bonus int not null default 100,
  decay_rate numeric not null default 2.5
);

create table if not exists public.options (
  id uuid primary key default uuid_generate_v4(),
  question_id uuid not null references public.questions(id) on delete cascade,
  label text not null,
  is_correct boolean not null default false,
  position int not null default 0
);

create table if not exists public.quiz_answers (
  id uuid primary key default uuid_generate_v4(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  option_id uuid null references public.options(id) on delete set null,
  option_ids uuid[] null,
  text_answer text null,
  rating_value int null,
  is_correct boolean null,
  response_time_ms int null,
  score int null,
  created_at timestamptz not null default now(),
  unique (question_id, participant_id)
);

-- Maintain sessions.live_question_id FK-like behavior via constraint trigger after tables exist
alter table public.sessions
  add constraint sessions_live_question_fk
  foreign key (live_question_id) references public.questions(id) on delete set null;

-- FUNCTIONS
create or replace function public.generate_join_code()
returns text
language sql
as $$
  select upper(encode(gen_random_bytes(4), 'hex')::text)::text; -- 8 hex chars
$$;

create or replace function public.compute_answer_score(a quiz_answers)
returns int
language plpgsql
as $$
declare
  q public.questions;
  is_right boolean := false;
  rt_ms int := a.response_time_ms;
  points int := 0;
  base int;
  bonus int;
  decay numeric;
begin
  select * into q from public.questions where id = a.question_id;
  base := q.base_points; bonus := q.speed_bonus; decay := q.decay_rate;

  if q.kind in ('word_cloud', 'open_text') then
    return 0; -- engagement only
  end if;

  if q.kind = 'rating' then
    -- Optional scoring: here simple 0 (no score). Extend if needed.
    return 0;
  end if;

  if q.kind = 'mcq' then
    select is_correct into is_right from public.options where id = a.option_id;
  elsif q.kind = 'multi' then
    -- correct if exactly matches set of correct options
    select coalesce(array_agg(id order by id), '{}') = coalesce(a.option_ids, '{}')
    into is_right
    from public.options where question_id = a.question_id and is_correct = true;
  end if;

  if not is_right then
    return 0;
  end if;

  if rt_ms is null or rt_ms < 0 then
    rt_ms := 0;
  end if;

  points := base + greatest(0, bonus - ceil((rt_ms::numeric / 1000.0) * decay))::int;
  return points;
end;
$$;

-- TRIGGER to calculate correctness and score on insert
create or replace function public.quiz_answers_bi_set_score()
returns trigger language plpgsql as $$
declare
  q public.questions;
  is_right boolean := null;
begin
  select * into q from public.questions where id = new.question_id;

  if q.kind = 'mcq' then
    select o.is_correct into is_right from public.options o where o.id = new.option_id;
  elsif q.kind = 'multi' then
    select coalesce(array_agg(id order by id), '{}') = coalesce(new.option_ids, '{}')
    into is_right
    from public.options where question_id = new.question_id and is_correct = true;
  elsif q.kind in ('word_cloud','open_text','rating') then
    is_right := null;
  end if;

  new.is_correct := is_right;
  new.score := public.compute_answer_score(new);
  return new;
end; $$;

drop trigger if exists trg_quiz_answers_bi on public.quiz_answers;
create trigger trg_quiz_answers_bi
before insert on public.quiz_answers
for each row execute function public.quiz_answers_bi_set_score();

-- LEADERBOARD VIEW
create or replace view public.v_leaderboard as
select
  a.session_id,
  a.participant_id,
  sum(coalesce(a.score,0)) as total_score
from public.quiz_answers a
group by a.session_id, a.participant_id;

-- Helpful index
create index if not exists idx_answers_session_question on public.quiz_answers(session_id, question_id);
create index if not exists idx_participants_session on public.participants(session_id);
create index if not exists idx_questions_session on public.questions(session_id);

-- RLS
alter table public.sessions enable row level security;
alter table public.participants enable row level security;
alter table public.questions enable row level security;
alter table public.options enable row level security;
alter table public.quiz_answers enable row level security;

-- Policies
-- Hosts (auth.uid()) manage their sessions
create policy if not exists host_select_sessions on public.sessions
  for select using (true);
create policy if not exists host_insert_sessions on public.sessions
  for insert with check (auth.uid() = host_id);
create policy if not exists host_update_sessions on public.sessions
  for update using (auth.uid() = host_id);

-- Participants may read their session data
create policy if not exists read_participants on public.participants
  for select using (true);
create policy if not exists insert_participants on public.participants
  for insert with check (true);

-- Questions/options readable in-session
create policy if not exists read_questions on public.questions for select using (true);
create policy if not exists manage_questions on public.questions for all using (auth.uid() = (select host_id from public.sessions s where s.id = questions.session_id)) with check (auth.uid() = (select host_id from public.sessions s where s.id = questions.session_id));

create policy if not exists read_options on public.options for select using (true);
create policy if not exists manage_options on public.options for all using (auth.uid() = (select host_id from public.sessions s join public.questions q on q.session_id = s.id where q.id = options.question_id)) with check (auth.uid() = (select host_id from public.sessions s join public.questions q on q.session_id = s.id where q.id = options.question_id));

-- Answers: insert by the participant only; readable for session
create policy if not exists read_answers on public.quiz_answers for select using (true);
create policy if not exists insert_answers on public.quiz_answers for insert with check (
  exists(
    select 1 from public.participants p
    where p.id = quiz_answers.participant_id
      and p.session_id = quiz_answers.session_id
  )
);

-- Utility function to set live question
create or replace function public.set_live_question(p_session_id uuid, p_question_id uuid)
returns void language sql as $$
  update public.sessions s set live_question_id = p_question_id where s.id = p_session_id;
$$;

-- Utility function to end a session
create or replace function public.end_session(p_session_id uuid)
returns void language sql as $$
  update public.sessions set is_ended = true where id = p_session_id;
$$;


