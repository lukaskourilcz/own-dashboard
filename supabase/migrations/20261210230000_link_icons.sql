-- Links: an icon address for a link whose site the favicon service does not know (owner request, 10 December 2026:
-- every link on the public page needs a logo). Null keeps the default, the favicon service by host name.
alter table public.ai_links
  add column icon_url text
    check (icon_url is null or (char_length(icon_url) <= 2000 and icon_url ~ '^(https://|data:image/(svg\+xml|png|x-icon|vnd\.microsoft\.icon)[;,])'));
