-- 날씨 대신 달마다 있었던 일(t)과 소감(r)을 300자까지 저장한다.
create or replace function public.yr_save(p_key text, p_patch jsonb) returns text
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
        't', left(coalesce(v->>'t', ''), 300), 'r', left(coalesce(v->>'r', ''), 300))
        -- 이전 화면이 보내는 날씨(w)는 그대로 둔다.
        || case when v ? 'w' then jsonb_build_object('w', left(v->>'w', 10)) else '{}'::jsonb end);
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
