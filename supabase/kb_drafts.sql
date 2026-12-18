-- =====================================================================
-- Мэдлэгийн сан: зөвлөх ноорог санал болгоно → агрономич баталгаажуулна.
-- Нийтлэлд зураг хавсаргах. Эрхлэгчид зөвхөн баталгаажсан нийтлэл харагдана.
-- Supabase → SQL Editor → бүтнээр нь хуулж → Run. Дахин ажиллуулж болно.
-- =====================================================================
alter table public.kb add column if not exists photo_url      text   not null default '';
alter table public.kb add column if not exists suggested_by   text   not null default '';
alter table public.kb add column if not exists source_request bigint;

drop policy if exists kb_select on public.kb;
drop policy if exists kb_insert on public.kb;
drop policy if exists kb_update on public.kb;
drop policy if exists kb_delete on public.kb;
-- Ажилтнууд бүгдийг, эрхлэгч зөвхөн баталгаажсаныг харна
create policy kb_select on public.kb for select to authenticated
  using (verified or public.my_role() in ('advisor','agronomist','admin','superadmin'));
-- Агрономич шууд нийтэлнэ; зөвлөх зөвхөн баталгаажаагүй ноорог санал болгоно
create policy kb_insert on public.kb for insert to authenticated
  with check (public.my_role() in ('agronomist','superadmin') or (public.my_role() = 'advisor' and verified = false));
create policy kb_update on public.kb for update to authenticated
  using (public.my_role() in ('agronomist','superadmin')) with check (public.my_role() in ('agronomist','superadmin'));
create policy kb_delete on public.kb for delete to authenticated
  using (public.my_role() in ('agronomist','superadmin'));

grant select, insert, update, delete on public.kb to authenticated;
notify pgrst, 'reload schema';
