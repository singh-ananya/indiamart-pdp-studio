-- Search needs no sign-in (user request Dec 2026): anyone can open saved search-filter
-- research and add new research without signing in.
--
-- Reading: the anonymous role may read every column except uploaded_by (the uploader's
-- work email), which stays readable by signed-in @indiamart.com users only.
-- Adding: the anonymous role may set only the research columns; uploaded_by is
-- 'anonymous' and uploaded_at is the server time, so neither can be faked.
-- No one can update or delete rows (unchanged). The app validates every row on read
-- and skips invalid ones, so a broken row never hides the last good research.
-- Additive only: a column default, two policies and column grants.

alter table public.search_filter_benchmarks
  alter column uploaded_by set default coalesce(auth.jwt() ->> 'email', 'anonymous');

create policy "anyone reads search filter benchmarks" on public.search_filter_benchmarks
  for select to anon using (true);

create policy "anyone adds search filter benchmarks" on public.search_filter_benchmarks
  for insert to anon
  with check (uploaded_by = 'anonymous');

revoke select, insert, update, delete on public.search_filter_benchmarks from anon;
grant select (id, category_key, category, entry_count, data, uploaded_at)
  on public.search_filter_benchmarks to anon;
grant insert (category_key, category, entry_count, data)
  on public.search_filter_benchmarks to anon;
