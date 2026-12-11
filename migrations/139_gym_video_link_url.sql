-- Attachable promo / ad link on gym clips (Instagram / TikTok-style CTA).
alter table public.gym_videos
  add column if not exists link_url text not null default '',
  add column if not exists link_label text not null default '';

comment on column public.gym_videos.link_url is
  'Optional https link shown as a CTA on the clip and in comments.';
comment on column public.gym_videos.link_label is
  'Optional CTA label (e.g. Learn more). Empty uses the link host.';
