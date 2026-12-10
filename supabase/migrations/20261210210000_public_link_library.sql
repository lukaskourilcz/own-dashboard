-- The public link library (owner request, 10 December 2026): a page the owner shares with friends, with the links by
-- category and a description, and nothing about which of his projects uses a link.
--
-- A link is public only when `public_description` is set. The private `description` often says where a tool was
-- used, so it is never shown publicly; the public text is written separately and a new link stays private until
-- someone writes one.
--
-- The anon role gets nothing: `ai_links` keeps its own-only RLS, and the page reads on the server with the service
-- role, selecting only title, URL, public description, pricing and category name (`src/lib/public-links.ts`).

alter table public.ai_links add column public_description text check (public_description is null or char_length(public_description) between 1 and 600);
create index ai_links_public on public.ai_links(category_id) where public_description is not null;
