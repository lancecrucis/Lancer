-- Run once in the Supabase SQL editor. Use only the publishable key in the web app.
create table if not exists public.lancer_items (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('record', 'attachment')),
  item_id text not null,
  payload jsonb,
  content_hash text,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, item_id)
);

alter table public.lancer_items enable row level security;
grant select, insert, update on public.lancer_items to authenticated;

drop policy if exists "Read own Lancer items" on public.lancer_items;
create policy "Read own Lancer items" on public.lancer_items
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Insert own Lancer items" on public.lancer_items;
create policy "Insert own Lancer items" on public.lancer_items
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Update own Lancer items" on public.lancer_items;
create policy "Update own Lancer items" on public.lancer_items
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

insert into storage.buckets (id, name, public)
values ('lancer-attachments', 'lancer-attachments', false)
on conflict (id) do nothing;

drop policy if exists "Read own Lancer attachments" on storage.objects;
create policy "Read own Lancer attachments" on storage.objects
  for select to authenticated
  using (bucket_id = 'lancer-attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Upload own Lancer attachments" on storage.objects;
create policy "Upload own Lancer attachments" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'lancer-attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
