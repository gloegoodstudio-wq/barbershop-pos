-- Restore Table Access Grants for Anon and Authenticated Roles
GRANT SELECT ON public.app_settings TO anon, authenticated;
GRANT ALL ON public.app_settings TO authenticated;

GRANT SELECT ON public.barbers TO anon, authenticated;
GRANT ALL ON public.barbers TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.bookings TO anon, authenticated;
GRANT ALL ON public.bookings TO authenticated;

GRANT SELECT ON public.disabled_slots TO anon, authenticated;
GRANT ALL ON public.disabled_slots TO authenticated;

-- Create RLS Policies for App Settings
DROP POLICY IF EXISTS "Allow public read app_settings" ON public.app_settings;
CREATE POLICY "Allow public read app_settings" ON public.app_settings
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow authenticated manage app_settings" ON public.app_settings;
CREATE POLICY "Allow authenticated manage app_settings" ON public.app_settings
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Create RLS Policies for Barbers
DROP POLICY IF EXISTS "Allow public read barbers" ON public.barbers;
CREATE POLICY "Allow public read barbers" ON public.barbers
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow authenticated manage barbers" ON public.barbers;
CREATE POLICY "Allow authenticated manage barbers" ON public.barbers
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Create RLS Policies for Bookings
DROP POLICY IF EXISTS "Allow public read bookings" ON public.bookings;
CREATE POLICY "Allow public read bookings" ON public.bookings
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow public insert bookings" ON public.bookings;
CREATE POLICY "Allow public insert bookings" ON public.bookings
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public update bookings" ON public.bookings;
CREATE POLICY "Allow public update bookings" ON public.bookings
  FOR UPDATE USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow authenticated manage bookings" ON public.bookings;
CREATE POLICY "Allow authenticated manage bookings" ON public.bookings
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Create RLS Policies for Disabled Slots
DROP POLICY IF EXISTS "Allow public read disabled_slots" ON public.disabled_slots;
CREATE POLICY "Allow public read disabled_slots" ON public.disabled_slots
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow authenticated manage disabled_slots" ON public.disabled_slots;
CREATE POLICY "Allow authenticated manage disabled_slots" ON public.disabled_slots
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
