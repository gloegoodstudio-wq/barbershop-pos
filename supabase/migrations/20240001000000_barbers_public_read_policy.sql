alter table public.barbers enable row level security;

create policy "Public can read active barbers"
  on public.barbers
  for select
  using (is_active = true);
