-- Organization profile banner (RedNote-style cover), separate from logo + gallery.
-- Run in Spojex SQL editor. Safe to re-run.

alter table public.organizations
  add column if not exists cover_url text;

comment on column public.organizations.cover_url is
  'Profile banner image. Empty → app shows a plain default (not gallery highlights).';

notify pgrst, 'reload schema';
