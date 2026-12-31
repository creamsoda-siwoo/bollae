-- 돌아볼래: 2026 돌아보기 + 2027 목표
-- 로그인 대신 브라우저가 만든 무작위 키를 쓰고, DB에는 키의 해시만 저장한다.
-- 테이블은 직접 접근할 수 없고 아래 yr_* 함수로만 읽고 쓴다.

create table public.yr_books (
  id          uuid primary key default gen_random_uuid(),
  owner_hash  text not null unique,
  share_id    text not null unique default left(replace(gen_random_uuid()::text, '-', ''), 20),
  nickname    text not null default '' check (char_length(nickname) <= 20),
  word        text not null default '' check (char_length(word) <= 12),
  months      jsonb not null default '{}',
  answers     jsonb not null default '{}',
  next_word   text not null default '' check (char_length(next_word) <= 12),
  letter      text not null default '' check (char_length(letter) <= 1000),
  shared      boolean not null default false,
  share_items text[] not null default '{months,word}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.yr_books is '돌아볼래: 한 사람의 2026 회고와 2027 다짐';

create table public.yr_goals (
  id         uuid primary key,
  book_id    uuid not null references public.yr_books(id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 60),
  category   text not null default '' check (char_length(category) <= 10),
  first_step text not null default '' check (char_length(first_step) <= 80),
  done       boolean not null default false,
  sort       bigint not null default 0,
  created_at timestamptz not null default now()
);
comment on table public.yr_goals is '돌아볼래: 2027 목표';
create index yr_goals_book_idx on public.yr_goals(book_id, sort);

alter table public.yr_books enable row level security;
alter table public.yr_goals enable row level security;
revoke all on public.yr_books, public.yr_goals from anon, authenticated;

create function public.yr_hash(p_key text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_key is null or p_key !~ '^[0-9a-f]{32}$' then
    raise exception 'invalid key' using errcode = '22023';
  end if;
  return encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
end $$;

create function public.yr_goals_json(p_book uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'category', category,
    'first_step', first_step, 'done', done, 'sort', sort) order by sort, id), '[]'::jsonb)
  from public.yr_goals where book_id = p_book
$$;

create function public.yr_load(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(b) - 'id' - 'owner_hash' || jsonb_build_object('goals', public.yr_goals_json(b.id))
  from public.yr_books b where owner_hash = public.yr_hash(p_key)
$$;

-- p_patch에 들어 있는 항목만 바꾼다. goals는 {id: 목표 | null(삭제)}.
create function public.yr_save(p_key text, p_patch jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  h text := public.yr_hash(p_key);
  b public.yr_books;
  k text;
  v jsonb;
begin
  if jsonb_typeof(p_patch) is distinct from 'object' or length(p_patch::text) > 60000 then
    raise exception 'invalid patch' using errcode = '22023';
  end if;
  insert into public.yr_books(owner_hash) values (h) on conflict (owner_hash) do nothing;
  select * into b from public.yr_books where owner_hash = h for update;

  for k, v in select * from jsonb_each(coalesce(p_patch->'months', '{}')) loop
    if k ~ '^([1-9]|1[0-2])$' then
      b.months := b.months || jsonb_build_object(k, jsonb_build_object(
        'w', left(coalesce(v->>'w', ''), 10), 't', left(coalesce(v->>'t', ''), 60)));
    end if;
  end loop;
  for k, v in select * from jsonb_each(coalesce(p_patch->'answers', '{}')) loop
    if k in ('best','thanks','learned','endured','loved','leave','tome') then
      b.answers := b.answers || jsonb_build_object(k, left(coalesce(v #>> '{}', ''), 500));
    end if;
  end loop;

  update public.yr_books set
    nickname  = left(coalesce(p_patch->>'nickname', b.nickname), 20),
    word      = left(coalesce(p_patch->>'word', b.word), 12),
    next_word = left(coalesce(p_patch->>'next_word', b.next_word), 12),
    letter    = left(coalesce(p_patch->>'letter', b.letter), 1000),
    shared    = coalesce((p_patch->>'shared')::boolean, b.shared),
    months    = b.months,
    answers   = b.answers,
    share_items = case when p_patch ? 'share_items' then array(
      select distinct x from jsonb_array_elements_text(p_patch->'share_items') x
      where x in ('months','word','next_word','goals','best','thanks','learned','endured','loved','leave','tome'))
      else b.share_items end,
    updated_at = now()
  where id = b.id;

  for k, v in select * from jsonb_each(coalesce(p_patch->'goals', '{}')) loop
    if jsonb_typeof(v) = 'null' then
      delete from public.yr_goals where id = k::uuid and book_id = b.id;
    else
      insert into public.yr_goals as g (id, book_id, title, category, first_step, done, sort)
      values (k::uuid, b.id, left(v->>'title', 60), left(coalesce(v->>'category', ''), 10),
        left(coalesce(v->>'first_step', ''), 80), coalesce((v->>'done')::boolean, false),
        coalesce((v->>'sort')::bigint, 0))
      on conflict (id) do update set title = excluded.title, category = excluded.category,
        first_step = excluded.first_step, done = excluded.done, sort = excluded.sort
      where g.book_id = b.id;
    end if;
  end loop;
  if (select count(*) from public.yr_goals where book_id = b.id) > 30 then
    raise exception 'too many goals' using errcode = '22023';
  end if;
  return b.share_id;
end $$;

-- 공유를 켠 사람이 고른 항목만 돌려준다. letter는 절대 포함하지 않는다.
create function public.yr_shared(p_share_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'nickname', nickname,
    'share_items', share_items,
    'months', case when 'months' = any(share_items) then months else '{}'::jsonb end,
    'word', case when 'word' = any(share_items) then word else '' end,
    'next_word', case when 'next_word' = any(share_items) then next_word else '' end,
    'answers', coalesce((select jsonb_object_agg(key, value) from jsonb_each(answers)
                         where key = any(share_items)), '{}'::jsonb),
    'goals', case when 'goals' = any(share_items) then public.yr_goals_json(id) else '[]'::jsonb end)
  from public.yr_books where share_id = p_share_id and shared
$$;

create function public.yr_delete(p_key text) returns void
language sql security definer set search_path = '' as $$
  delete from public.yr_books where owner_hash = public.yr_hash(p_key)
$$;

revoke all on function public.yr_hash(text), public.yr_goals_json(uuid), public.yr_load(text),
  public.yr_save(text, jsonb), public.yr_shared(text), public.yr_delete(text) from public, anon, authenticated;
grant execute on function public.yr_load(text), public.yr_save(text, jsonb),
  public.yr_shared(text), public.yr_delete(text) to anon, authenticated;
