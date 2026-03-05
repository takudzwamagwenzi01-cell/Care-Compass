-- Safely add missing alert fields required by the UI
BEGIN;

ALTER TABLE public.alerts
  ADD COLUMN IF NOT EXISTS patient_id UUID,
  ADD COLUMN IF NOT EXISTS ward_name TEXT,
  ADD COLUMN IF NOT EXISTS alert_time TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS nurse_arrival_time TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS response_time_minutes NUMERIC,
  ADD COLUMN IF NOT EXISTS response_category TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending';

-- Add foreign key for patient_id if not already present
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'alerts_patient_id_fkey'
  ) THEN
    ALTER TABLE public.alerts
      ADD CONSTRAINT alerts_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.patients(id);
  END IF;
EXCEPTION WHEN duplicate_object THEN
  -- ignore
  NULL;
END;
$$;

-- Add a status check constraint if missing
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'alerts_status_check'
  ) THEN
    ALTER TABLE public.alerts
      ADD CONSTRAINT alerts_status_check CHECK (status IN ('pending','resolved'));
  END IF;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END;
$$;

COMMIT;

-- Note: This migration intentionally keeps things minimal (no triggers/policies)
-- since those are managed in earlier migrations. It only ensures columns exist
-- to let the UI insert alert_time, ward_name, patient_id and related fields.
