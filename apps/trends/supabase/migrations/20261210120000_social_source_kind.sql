-- Adds 'social' as a source kind: posts from TikTok, Instagram and YouTube that an outside runner collects and posts in
-- (apps/trends/lib/social.ts). Nothing else changes; existing rows already satisfy the wider list.
alter table public.sources drop constraint if exists sources_kind_check;
alter table public.sources add constraint sources_kind_check check (kind in ('gdelt','rss','youtube','manual','licensed','social'));
