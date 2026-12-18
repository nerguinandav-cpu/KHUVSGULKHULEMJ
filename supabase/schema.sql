-- =====================================================================
-- Хөвсгөл Хүлэмж — Supabase өгөгдлийн сангийн бүтэц
-- Supabase → SQL Editor → New query → энэ файлыг бүтнээр нь хуулж → Run
-- Дахин ажиллуулж болно (байгаа зүйлийг дахин үүсгэхгүй).
-- =====================================================================

-- ---------------------------------------------------------------- PROFILES
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  role        text not null default 'owner',
  full_name   text not null default '',
  phone       text not null default '',
  soum        text not null default '',
  code        text unique,
  created_at  timestamptz not null default now()
);
create sequence if not exists public.greenhouse_code_seq start 1001;
-- Шинэ баганууд (хуучин суулгацад нэмнэ)
alter table public.profiles add column if not exists requested_role text;
alter table public.profiles add column if not exists blocked boolean not null default false;
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('owner','advisor','agronomist','admin','superadmin','pending'));

-- Нэвтэрсэн хэрэглэгчийн дүр (RLS дотор ашиглана). Хаагдсан хэрэглэгчид эрх байхгүй.
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and not blocked and role <> 'pending'
$$;

-- Шинэ хэрэглэгч бүртгүүлэхэд профайл автоматаар үүснэ.
-- Эрхлэгч шууд 'owner' болно. Ажилтан бүртгүүлбэл 'pending' болж, админ зөвшөөрнө.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare req text := new.raw_user_meta_data->>'staff_request';
begin
  if req in ('advisor','agronomist','admin','superadmin') then
    insert into public.profiles (id, role, requested_role, full_name, phone)
    values (new.id, 'pending', req,
            coalesce(new.raw_user_meta_data->>'full_name', ''),
            coalesce(new.raw_user_meta_data->>'phone', ''))
    on conflict (id) do nothing;
  else
    insert into public.profiles (id, role, full_name, phone, soum, code)
    values (new.id, 'owner',
            coalesce(new.raw_user_meta_data->>'full_name', ''),
            coalesce(new.raw_user_meta_data->>'phone', ''),
            coalesce(new.raw_user_meta_data->>'soum', ''),
            'ХВ-' || nextval('public.greenhouse_code_seq'))
    on conflict (id) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Ажилтны эрх олгох (зөвхөн SQL Editor-оос ажиллана)
--   select public.set_staff('zovloh@example.com', 'advisor', 'Г. Сарантуяа');
create or replace function public.set_staff(p_email text, p_role text, p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  select id into uid from auth.users where lower(email) = lower(p_email);
  if uid is null then return 'Ийм имэйлтэй хэрэглэгч алга: ' || p_email; end if;
  insert into public.profiles (id, role, full_name) values (uid, p_role, p_name)
  on conflict (id) do update set role = excluded.role, full_name = excluded.full_name, code = null,
    requested_role = null, blocked = false;
  return 'OK: ' || p_email || ' → ' || p_role;
end $$;
revoke all on function public.set_staff(text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- REQUESTS
create table if not exists public.requests (
  id              bigint primary key,
  owner_id        uuid references public.profiles(id) on delete set null default auth.uid(),
  code            text not null default '',
  owner_name      text not null default '',
  soum            text not null default '',
  phone           text not null default '',
  channel         text not null default 'app',
  category        text not null default '',
  status          text not null default 'new' check (status in ('new','expert','answered')),
  text            text not null,
  photo_url       text not null default '',
  internal_note   text not null default '',
  expert_opinion  text not null default '',
  final_advice    text not null default '',
  helpful         boolean,
  created_at      timestamptz not null default now()
);
create index if not exists requests_owner_idx on public.requests(owner_id);
create index if not exists requests_status_idx on public.requests(status);

-- Эрхлэгч хүсэлт илгээхэд нэр, утас, сумыг профайлаас нь бөглөнө (хуурамчаар бичихээс сэргийлнэ)
create or replace function public.requests_fill_owner() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  if public.my_role() = 'owner' then
    select * into p from public.profiles where id = auth.uid();
    new.owner_id := auth.uid(); new.code := p.code; new.owner_name := p.full_name;
    new.phone := p.phone; new.soum := p.soum; new.status := 'new';
    new.expert_opinion := ''; new.final_advice := ''; new.helpful := null;
  else
    new.owner_id := null;
  end if;
  return new;
end $$;
drop trigger if exists requests_fill_owner on public.requests;
create trigger requests_fill_owner before insert on public.requests
  for each row execute function public.requests_fill_owner();

-- Агрономичид эрхлэгчийн нэр, утас харагдахгүй байх тусгай харагдац
create or replace view public.expert_cases with (security_invoker = false) as
  select id, code, channel, category, status, text, photo_url, internal_note, expert_opinion, created_at
  from public.requests
  where status = 'expert' and public.my_role() = 'agronomist';

-- Агрономичийн дүгнэлт
create or replace function public.submit_expert_opinion(p_id bigint, p_opinion text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() <> 'agronomist' then raise exception 'Эрх хүрэлцэхгүй'; end if;
  update public.requests set expert_opinion = p_opinion where id = p_id and status = 'expert';
end $$;

-- Эрхлэгч зөвлөгөөнд үнэлгээ өгөх
create or replace function public.rate_request(p_id bigint, p_helpful boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.requests set helpful = p_helpful
  where id = p_id and owner_id = auth.uid() and status = 'answered';
end $$;

-- ---------------------------------------------------------------- HARVESTS
create table if not exists public.harvests (
  id          bigint primary key,
  owner_id    uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  crop        text not null,
  date        date not null,
  kg          numeric not null check (kg >= 0),
  sold        numeric not null default 0 check (sold >= 0),
  created_at  timestamptz not null default now()
);
create index if not exists harvests_owner_idx on public.harvests(owner_id);

-- ---------------------------------------------------------------- INSPECTIONS
create table if not exists public.inspections (
  id          bigint primary key,
  advisor_id  uuid references public.profiles(id) on delete set null default auth.uid(),
  code        text not null,
  status      text not null,
  note        text not null default '',
  gps         text not null default '',
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- ALERTS
create table if not exists public.alerts (
  id          bigint primary key,
  type        text not null default 'info',
  soum        text not null default 'Бүх сум',
  text        text not null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- KNOWLEDGE BASE
create table if not exists public.kb (
  id          bigint primary key,
  crop        text not null default 'Нийтлэг',
  category    text not null default '',
  topic       text not null,
  cause       text not null default '',
  action      text not null default '',
  tags        text[] not null default '{}',
  author      text not null default '',
  verified    boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- ROW LEVEL SECURITY
alter table public.profiles    enable row level security;
alter table public.requests    enable row level security;
alter table public.harvests    enable row level security;
alter table public.inspections enable row level security;
alter table public.alerts      enable row level security;
alter table public.kb          enable row level security;

do $$ declare r record; begin
  for r in select policyname, tablename from pg_policies
           where schemaname = 'public' and tablename in ('profiles','requests','harvests','inspections','alerts','kb')
  loop execute format('drop policy %I on public.%I', r.policyname, r.tablename); end loop;
end $$;

-- profiles: өөрийнхөө профайлыг харна; зөвлөх, хяналт бүгдийг харна
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.my_role() in ('advisor','admin','superadmin'));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid() and public.my_role() is not null) with check (id = auth.uid());

-- requests
create policy requests_owner_select on public.requests for select to authenticated
  using ((owner_id = auth.uid() and public.my_role() = 'owner') or public.my_role() in ('advisor','admin','superadmin'));
create policy requests_insert on public.requests for insert to authenticated
  with check (public.my_role() in ('owner','advisor'));
create policy requests_advisor_update on public.requests for update to authenticated
  using (public.my_role() = 'advisor') with check (public.my_role() = 'advisor');
create policy requests_advisor_delete on public.requests for delete to authenticated
  using (public.my_role() = 'advisor');

-- harvests: эрхлэгч өөрийнхөө; хяналт бүгдийг харна
create policy harvests_select on public.harvests for select to authenticated
  using ((owner_id = auth.uid() and public.my_role() = 'owner') or public.my_role() in ('admin','superadmin'));
create policy harvests_insert on public.harvests for insert to authenticated
  with check (owner_id = auth.uid() and public.my_role() = 'owner');
create policy harvests_update on public.harvests for update to authenticated
  using (owner_id = auth.uid() and public.my_role() = 'owner') with check (owner_id = auth.uid());
create policy harvests_delete on public.harvests for delete to authenticated
  using (owner_id = auth.uid() and public.my_role() = 'owner');

-- inspections: зөвлөх бичнэ; зөвлөх, хяналт харна
create policy inspections_select on public.inspections for select to authenticated
  using (public.my_role() in ('advisor','admin','superadmin'));
create policy inspections_insert on public.inspections for insert to authenticated
  with check (public.my_role() = 'advisor');

-- alerts: бүгд харна; хяналт бичнэ
create policy alerts_select on public.alerts for select to authenticated using (public.my_role() is not null);
create policy alerts_insert on public.alerts for insert to authenticated
  with check (public.my_role() = 'admin');
create policy alerts_delete on public.alerts for delete to authenticated
  using (public.my_role() in ('admin','superadmin'));

-- kb: бүгд уншина; агрономич засна
create policy kb_select on public.kb for select to authenticated using (public.my_role() is not null);
create policy kb_insert on public.kb for insert to authenticated
  with check (public.my_role() = 'agronomist');
create policy kb_update on public.kb for update to authenticated
  using (public.my_role() in ('agronomist','superadmin')) with check (public.my_role() in ('agronomist','superadmin'));
create policy kb_delete on public.kb for delete to authenticated
  using (public.my_role() in ('agronomist','superadmin'));

-- ---------------------------------------------------------------- СИСТЕМИЙН АДМИН
-- Бүх функц эхлээд дуудагч нь 'superadmin' эсэхийг шалгана.
create or replace function public.admin_guard() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.my_role(), '') <> 'superadmin' then raise exception 'Зөвхөн системийн админд зөвшөөрөгдөнө'; end if;
end $$;

create or replace function public.admin_list_users()
returns table (id uuid, email text, role text, requested_role text, blocked boolean, full_name text,
               phone text, soum text, code text, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.admin_guard();
  return query
    select p.id, u.email::text, p.role, p.requested_role, p.blocked, p.full_name, p.phone, p.soum, p.code,
           p.created_at, u.last_sign_in_at
    from public.profiles p join auth.users u on u.id = p.id
    order by (p.role = 'pending') desc, p.created_at desc;
end $$;

create or replace function public.admin_set_role(p_id uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.admin_guard();
  if p_id = auth.uid() then raise exception 'Өөрийнхөө эрхийг өөрчлөх боломжгүй'; end if;
  if p_role not in ('owner','advisor','agronomist','admin') then raise exception 'Буруу эрх: %', p_role; end if;
  update public.profiles set role = p_role, requested_role = null,
    code = case when p_role = 'owner' then coalesce(code, 'ХВ-' || nextval('public.greenhouse_code_seq')) else code end
  where id = p_id and role <> 'superadmin';
end $$;

create or replace function public.admin_set_blocked(p_id uuid, p_blocked boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.admin_guard();
  if p_id = auth.uid() then raise exception 'Өөрийгөө хаах боломжгүй'; end if;
  update public.profiles set blocked = p_blocked where id = p_id and role <> 'superadmin';
end $$;

create or replace function public.admin_update_profile(p_id uuid, p_name text, p_phone text, p_soum text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.admin_guard();
  update public.profiles set full_name = coalesce(p_name, full_name), phone = coalesce(p_phone, phone),
    soum = coalesce(p_soum, soum) where id = p_id;
end $$;

create or replace function public.admin_stats() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.admin_guard();
  return json_build_object(
    'users', (select count(*) from public.profiles),
    'by_role', (select coalesce(json_object_agg(role, n), '{}'::json) from (select role, count(*) n from public.profiles group by role) t),
    'blocked', (select count(*) from public.profiles where blocked),
    'requests', (select count(*) from public.requests),
    'req_new', (select count(*) from public.requests where status = 'new'),
    'req_expert', (select count(*) from public.requests where status = 'expert'),
    'req_answered', (select count(*) from public.requests where status = 'answered'),
    'req_late', (select count(*) from public.requests where status <> 'answered' and created_at < now() - interval '24 hours'),
    'helpful', (select count(*) from public.requests where helpful),
    'unhelpful', (select count(*) from public.requests where helpful = false),
    'harvest_kg', (select coalesce(sum(kg), 0) from public.harvests),
    'kb', (select count(*) from public.kb),
    'alerts', (select count(*) from public.alerts)
  );
end $$;

-- ---------------------------------------------------------------- GRANTS
revoke all on public.profiles, public.requests, public.harvests, public.inspections, public.alerts, public.kb from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select, update (full_name, phone, soum) on public.profiles to authenticated;
grant select, insert, update, delete on public.requests, public.harvests, public.kb to authenticated;
grant select, insert on public.inspections to authenticated;
grant select, insert, delete on public.alerts to authenticated;
grant select on public.expert_cases to authenticated;
grant execute on function public.my_role() to authenticated;
grant execute on function public.submit_expert_opinion(bigint, text) to authenticated;
grant execute on function public.rate_request(bigint, boolean) to authenticated;
revoke all on function public.admin_guard(), public.admin_list_users(), public.admin_set_role(uuid, text),
  public.admin_set_blocked(uuid, boolean), public.admin_update_profile(uuid, text, text, text), public.admin_stats() from public, anon;
grant execute on function public.admin_guard(), public.admin_list_users(), public.admin_set_role(uuid, text),
  public.admin_set_blocked(uuid, boolean), public.admin_update_profile(uuid, text, text, text), public.admin_stats() to authenticated;
revoke all on public.profiles, public.requests, public.harvests, public.inspections, public.alerts, public.kb from anon;
revoke all on public.expert_cases from anon;

-- ---------------------------------------------------------------- МЭДЛЭГИЙН САНГИЙН АНХНЫ НИЙТЛЭЛ
insert into public.kb (id, crop, category, topic, cause, action, tags, author) values
(1, 'Өргөст хэмх', 'Услалт, бордоо', 'Навч шарлах',
 'Азотын дутагдал эсвэл хүйтэн усаар услах. Доод навчнаас эхэлж шарлавал ихэвчлэн азот дутсан байдаг.',
 'Усыг саванд нарны илчинд бүлээсгэж (18–22°C) услах. Тахианы сангасны хандыг 1:15 харьцаагаар шингэлж 10 хоногт нэг удаа өгөх.',
 ARRAY['шар','шарлах','шарлаад','навч','азот','хүйтэн ус']::text[], 'Др. Б. Энхтайван'),
(2, 'Нийтлэг', 'Өвчин, хортон', 'Цагаан эрвээхэй (цагаан ялаа)',
 'Хүлэмжийн агаар бүгчим, чийглэг болох, агааржуулалт муу.',
 'Шар өнгийн наалдамхай урхи 10 м² тутамд 1-ийг өлгөх. Сармисны хандаар (100 г сармис / 1 л ус) навчны доод талыг 5 хоногийн зайтай 3 удаа шүрших.',
 ARRAY['цагаан','эрвээхэй','ялаа','шавж','хортон']::text[], 'Хөвсгөл Хүлэмж гарын авлага'),
(3, 'Улаан лооль', 'Өвчин, хортон', 'Фитофтороз (хүрэн ялзрал)',
 'Хөрсний хэт чийгшил, шөнийн сэрүүн агаар, навчин дээр ус тогтох.',
 'Өвчилсөн доод навчийг тайрч устгах. Агааржуулалтыг сайжруулж 5 хоног усалгааг зогсоох. Шаардлагатай бол Фитоспорин-М био бэлдмэлийг 10 л усанд 5 г найруулж шүрших.',
 ARRAY['хүрэн','хүрэнтэх','хуйлрах','ялзрал','фитофтороз','толбо','лооль']::text[], 'Др. Б. Энхтайван'),
(4, 'Нийтлэг', 'Дулаан, хөрс', 'Шөнийн хүйтрэлтээс хамгаалах',
 'Хөвсгөлд 5–6-р сар, 8-р сарын сүүлээр шөнө 0°C-аас доош хүйтрэх нь элбэг.',
 'Суулгацыг агро-хальсаар (спанбонд) давхар хучих. Хүлэмжинд ус дүүргэсэн хар торх тавьж өдрийн дулааныг хуримтлуулах. Утаа гаргадаг зуух, задгай гал хэрэглэхгүй — утаа ургамлыг гэмтээж, хүнд аюултай.',
 ARRAY['хүйтрэх','хүйтрэлт','хүйтэн','халаах','утаа','дулаан','шөнө','хяруу']::text[], 'Хөвсгөл аймгийн ХХААГ'),
(5, 'Өргөст хэмх', 'Өвчин, хортон', 'Нунтаг мөөг (цагаан толбо)',
 'Өдөр шөнийн температурын их зөрүү, агааржуулалт муу, хүйтэн усаар услах.',
 'Өвчилсөн навчийг түүж устгах. Хүлэмжийг өдөр агааржуулж, шөнө битүүлэх. 1 л усанд 1 халбага хүнсний сод, бага зэрэг шингэн саван хольж 7 хоногийн зайтай шүрших.',
 ARRAY['цагаан','нунтаг','толбо','мөөг','мөөгөнцөр','хэмх']::text[], 'Др. Б. Энхтайван'),
(6, 'Улаан лооль', 'Услалт, бордоо', 'Цэцэг унах, үр жимс тогтохгүй',
 'Хүлэмжийн температур 30°C-аас дээш халах, тоос хүртэх муу, азот хэт их.',
 'Өглөө 10–11 цагт цэцэгтэй ишийг зөөлөн сэгсрэх. Өдрийн халуунд салхивч нээх. Азоттой бордоог багасгаж, фосфор-калитай бордоо өгөх.',
 ARRAY['цэцэг','унах','жимс','тогтох','тоос','лооль']::text[], 'Хөвсгөл Хүлэмж гарын авлага'),
(7, 'Нийтлэг', 'Өвчин, хортон', 'Аалзан хачиг',
 'Хуурай, халуун агаар. Навчны доод талд нарийн тор, шар цэг цэг толбо гарна.',
 'Навчны доод талыг хүйтэн усаар шүрших, агаарын чийгийг нэмэх. Сонгины хальсны хандаар (200 г / 10 л ус) 5 хоногийн зайтай шүрших.',
 ARRAY['хачиг','аалз','тор','цэг','хуурай']::text[], 'Др. Б. Энхтайван'),
(8, 'Нийтлэг', 'Услалт, бордоо', 'Усалгааны зөв горим',
 'Хэт их эсвэл хүйтэн усаар услах нь үндэс ялзрах, өсөлт удаашрах шалтгаан болно.',
 'Өглөө 10 цагаас өмнө 18–22°C устай услах. Шилжүүлсний дараа эхний 7 хоногт 2 өнжөөд, дараа нь хөрсний 5 см гүнд хуурайшсан үед услах. Навч дээр ус цацахгүй, ёроолоор нь услах.',
 ARRAY['услах','усалгаа','ус','хэд','хоног','үндэс']::text[], 'Хөвсгөл Хүлэмж гарын авлага'),
(9, 'Чинжүү', 'Дулаан, хөрс', 'Өсөлт удаан, навч хумигдах',
 'Хөрсний дулаан 15°C-аас бага, калийн дутагдал.',
 'Хөрсний гадаргууг хар хальсаар хучиж дулаацуулах. Модны үнсийг (1 аяга / 10 л ус) 2 хоног дэвтээж усалгаатай хамт өгөх.',
 ARRAY['хумигдах','удаан','өсөлт','чинжүү','кали','үнс']::text[], 'Др. Б. Энхтайван')
on conflict (id) do nothing;

select 'Бэлэн боллоо ✅' as result;

-- Мэдээллийн самбар (board) болон my_advisors(): supabase/board.sql-ийг тусад нь ажиллуулна.

-- Мэдлэгийн сангийн ноорог, зураг: supabase/kb_drafts.sql-ийг тусад нь ажиллуулна.
-- Сайтын зураг: supabase/site_images.sql-ийг тусад нь ажиллуулна.
