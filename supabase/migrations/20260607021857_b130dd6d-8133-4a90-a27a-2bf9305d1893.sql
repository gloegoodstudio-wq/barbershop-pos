-- Enable RLS on all tables. Access is via service_role only (server functions),
-- so no public policies are needed. RLS being enabled with no policies = deny all
-- to anon/authenticated, while service_role bypasses RLS.

ALTER TABLE public.barbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disabled_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

-- Revoke any default public access; only service_role should reach these tables.
REVOKE ALL ON public.barbers FROM anon, authenticated;
REVOKE ALL ON public.bookings FROM anon, authenticated;
REVOKE ALL ON public.disabled_slots FROM anon, authenticated;
REVOKE ALL ON public.app_settings FROM anon, authenticated;

GRANT ALL ON public.barbers TO service_role;
GRANT ALL ON public.bookings TO service_role;
GRANT ALL ON public.disabled_slots TO service_role;
GRANT ALL ON public.app_settings TO service_role;
