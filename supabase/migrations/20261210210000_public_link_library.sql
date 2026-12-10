-- The public link library (owner request, 10 December 2026): a page the owner shares with friends, with the links by
-- category and a description, and nothing about which of his projects uses a link.
--
-- A link is public only when `public_description` is set. The private `description` often says where a tool was
-- used, so it is never shown publicly; the public text is written separately and a new link stays private until
-- someone writes one. Ideas and saved Instagram tips are never public.
--
-- The page reads through `public_link_library()`, a security definer function that returns only the public columns,
-- so `ai_links` keeps its own-only RLS and the anon role gets no table access. The dashboard has one owner; with more
-- accounts the function would have to name whose library it returns.

alter table public.ai_links add column public_description text check (public_description is null or char_length(public_description) between 1 and 600);

create function public.public_link_library()
returns table (title text, url text, description text, pricing text, category text, category_order integer)
language sql stable security definer set search_path='' as $$
 select l.title, l.url, l.public_description, l.pricing, coalesce(c.name,'Other'), coalesce(c.sort_order,2147483647)
 from public.ai_links l left join public.ai_categories c on c.id=l.category_id
 where l.public_description is not null and l.record_type='link' and l.tip_group is null
 order by 6, 5, lower(l.title), l.url
$$;
revoke all on function public.public_link_library() from public;
grant execute on function public.public_link_library() to anon,authenticated,service_role;
