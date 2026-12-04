-- 0107: shoppers could not read cms_pages, blog_posts and brands: since 0043 their read policy calls
-- has_permission, which anon may not execute, so every anonymous query failed and the shop fell back to
-- the texts written in the code. Anonymous visitors get their own policy; staff rules are unchanged.
alter policy cms_pages_public_read on public.cms_pages to authenticated;
drop policy if exists cms_pages_anon_read on public.cms_pages;
create policy cms_pages_anon_read on public.cms_pages for select to anon using (is_published);

alter policy blog_posts_public_read on public.blog_posts to authenticated;
drop policy if exists blog_posts_anon_read on public.blog_posts;
create policy blog_posts_anon_read on public.blog_posts for select to anon using (is_published);

alter policy brands_public_read on public.brands to authenticated;
drop policy if exists brands_anon_read on public.brands;
create policy brands_anon_read on public.brands for select to anon using (is_active);
