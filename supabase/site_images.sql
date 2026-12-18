-- =====================================================================
-- Сайтын зураг: нүүр/нэвтрэх хуудас, сургалтын модулиуд.
-- Агрономич, аймгийн хяналт, системийн админ аппаас өөрсдөө солино.
-- Нэвтрээгүй хүнд ч (нэвтрэх хуудсанд) харагдах тул anon унших эрхтэй.
-- Supabase → SQL Editor → бүтнээр нь хуулж → Run. Дахин ажиллуулж болно.
-- =====================================================================
create table if not exists public.site_images (
  key         text primary key,
  photo_url   text not null default '',
  updated_by  text not null default '',
  updated_at  timestamptz not null default now()
);
alter table public.site_images enable row level security;
drop policy if exists site_images_select on public.site_images;
drop policy if exists site_images_write  on public.site_images;
create policy site_images_select on public.site_images for select to anon, authenticated using (true);
create policy site_images_write on public.site_images for all to authenticated
  using (public.my_role() in ('agronomist','admin','superadmin'))
  with check (public.my_role() in ('agronomist','admin','superadmin'));
grant select on public.site_images to anon, authenticated;
grant insert, update, delete on public.site_images to authenticated;
notify pgrst, 'reload schema';
