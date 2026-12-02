-- Search-filter benchmark research (see src/lib/search/filter-benchmark.ts), shared by
-- everyone using PDP Genie's Search mode. Each import or research run adds a row; the
-- newest row per category is the one in use, and older rows stay as history. Rows are
-- never updated or deleted by users.
--
-- Access mirrors pdp_benchmarks: signed-in @indiamart.com users only.
-- Depends on public.is_indiamart_user() from 20261027120000_mcat_config.sql.
-- Additive only: creates one new table and its policies.

create table public.search_filter_benchmarks (
  id bigint generated always as identity primary key,
  category_key text not null check (category_key <> '' and category_key = lower(category_key)),
  category text not null check (category <> ''),
  entry_count integer not null check (entry_count between 1 and 50),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 1000000),
  uploaded_by text not null default (auth.jwt() ->> 'email'),
  uploaded_at timestamptz not null default now()
);

create index search_filter_benchmarks_category_idx
  on public.search_filter_benchmarks (category_key, uploaded_at desc);

alter table public.search_filter_benchmarks enable row level security;

create policy "indiamart users read search filter benchmarks" on public.search_filter_benchmarks
  for select to authenticated using (public.is_indiamart_user());

create policy "indiamart users add search filter benchmarks" on public.search_filter_benchmarks
  for insert to authenticated
  with check (
    public.is_indiamart_user()
    and uploaded_by = (auth.jwt() ->> 'email')
  );

-- No update or delete policies: history cannot be changed from the app.
