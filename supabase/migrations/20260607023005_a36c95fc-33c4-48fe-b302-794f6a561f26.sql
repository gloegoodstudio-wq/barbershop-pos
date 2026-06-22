-- Add booking-related columns to existing barbers table
ALTER TABLE public.barbers
  ADD COLUMN IF NOT EXISTS open_time time without time zone NOT NULL DEFAULT '10:00:00',
  ADD COLUMN IF NOT EXISTS close_time time without time zone NOT NULL DEFAULT '21:00:00',
  ADD COLUMN IF NOT EXISTS session_duration_minutes integer NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS active_days integer[] NOT NULL DEFAULT ARRAY[0,1,2,3,4,5,6],
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;