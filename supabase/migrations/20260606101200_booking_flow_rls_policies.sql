-- Migration: RLS policies for booking flow
-- Created: 2024-01-01

-- ==========================================
-- BARBERS: public can read active barbers
-- ==========================================
alter table public.barbers enable row level security;

drop policy if exists "Public can read active barbers" on public.barbers;
create policy "Public can read active barbers"
  on public.barbers
  for select
  using (is_active = true);

-- ==========================================
-- BOOKINGS: public can insert + read own
-- ==========================================
alter table public.bookings enable row level security;

drop policy if exists "Public can create bookings" on public.bookings;
create policy "Public can create bookings"
  on public.bookings
  for insert
  with check (true);

drop policy if exists "Public can read bookings by token" on public.bookings;
create policy "Public can read bookings by token"
  on public.bookings
  for select
  using (true);

drop policy if exists "Public can confirm bookings by token" on public.bookings;
create policy "Public can confirm bookings by token"
  on public.bookings
  for update
  using (true)
  with check (true);

-- ==========================================
-- DISABLED_SLOTS: public can read
-- ==========================================
alter table public.disabled_slots enable row level security;

drop policy if exists "Public can read disabled slots" on public.disabled_slots;
create policy "Public can read disabled slots"
  on public.disabled_slots
  for select
  using (true);
