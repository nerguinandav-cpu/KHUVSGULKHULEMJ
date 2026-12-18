-- =====================================================================
-- Мэдээллийн самбар: зар мэдээ, зах зээлийн үнэ, худалдан авагч, шилдэг туршлага,
-- цаг үеийн мэдээлэл (зурагтай). Зөвлөх, агрономич, хяналт, админ оруулна; бүгд уншина.
-- Мөн эрхлэгч өөрийн зөвлөхийн нэр, утсыг харах функц.
-- Supabase → SQL Editor → энэ файлыг бүтнээр нь хуулж → Run. Дахин ажиллуулж болно.
-- =====================================================================
create table if not exists public.board (
  id          bigint primary key,
  kind        text not null check (kind in ('news','price','buyer','story','event')),
  title       text not null default '',
  body        text not null default '',
  crop        text not null default '',
  price       numeric,
  place       text not null default '',
  phone       text not null default '',
  event_date  date,
  author      text not null default '',
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
-- 'news' (зар мэдээ) төрлийг хуучин хүснэгтэд нэмнэ
alter table public.board drop constraint if exists board_kind_check;
alter table public.board add constraint board_kind_check check (kind in ('news','price','buyer','story','event'));
-- Цаг үеийн мэдээний зураг (шахсан зураг, data URL)
alter table public.board add column if not exists photo_url text not null default '';
alter table public.board enable row level security;
drop policy if exists board_select on public.board;
drop policy if exists board_insert on public.board;
drop policy if exists board_delete on public.board;
create policy board_select on public.board for select to authenticated
  using (public.my_role() is not null);
create policy board_insert on public.board for insert to authenticated
  with check (public.my_role() in ('advisor','agronomist','admin','superadmin'));
create policy board_delete on public.board for delete to authenticated
  using (created_by = auth.uid() or public.my_role() in ('admin','superadmin'));

-- Хүснэгтийн эрх (RLS-ээс гадна заавал хэрэгтэй)
grant select, insert, delete on public.board to authenticated;

-- Эрхлэгчид харагдах зөвлөхүүд: ижил сумын зөвлөх эхэнд; зөвхөн нэр, утас, сум.
create or replace function public.my_advisors()
returns table (full_name text, phone text, soum text)
language sql stable security definer set search_path = public as $$
  select a.full_name, a.phone, a.soum
  from public.profiles a
  where a.role = 'advisor' and not a.blocked and public.my_role() is not null
  order by (split_part(a.soum, ',', 1) <> split_part(coalesce((select soum from public.profiles where id = auth.uid()), ''), ',', 1)), a.full_name
  limit 3
$$;
revoke all on function public.my_advisors() from public;
grant execute on function public.my_advisors() to authenticated;

-- API-д шинэ хүснэгтийг шууд таниулна
notify pgrst, 'reload schema';
