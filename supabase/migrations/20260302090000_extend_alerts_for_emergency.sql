-- Add additional fields to alerts for emergency tracking

BEGIN;

ALTER TABLE public.alerts
  ADD COLUMN patient_id UUID REFERENCES public.patients(id),
  ADD COLUMN ward_name TEXT,
  ADD COLUMN alert_time TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN nurse_arrival_time TIMESTAMPTZ,
  ADD COLUMN response_time_minutes INTEGER,
  ADD COLUMN status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','resolved'));

-- Update policies: allow nurses to update alerts as well
DROP POLICY IF EXISTS "Staff updates alerts" ON public.alerts;
CREATE POLICY "Staff updates alerts" ON public.alerts FOR UPDATE TO authenticated USING (
  public.has_role(auth.uid(), 'admin') OR
  public.has_role(auth.uid(), 'emergency') OR
  public.has_role(auth.uid(), 'nurse')
);

-- Trigger function to compute response time and set status
CREATE OR REPLACE FUNCTION public.compute_alert_response() RETURNS trigger AS $$
BEGIN
  IF NEW.nurse_arrival_time IS NOT NULL
     AND (OLD.nurse_arrival_time IS NULL OR NEW.nurse_arrival_time <> OLD.nurse_arrival_time) THEN
    NEW.response_time_minutes := EXTRACT(EPOCH FROM (NEW.nurse_arrival_time - NEW.alert_time)) / 60;
    NEW.status := 'resolved';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_alert_compute_response ON public.alerts;
CREATE TRIGGER trg_alert_compute_response
BEFORE UPDATE ON public.alerts
FOR EACH ROW
WHEN (NEW.nurse_arrival_time IS NOT NULL AND (OLD.nurse_arrival_time IS NULL OR NEW.nurse_arrival_time <> OLD.nurse_arrival_time))
EXECUTE FUNCTION public.compute_alert_response();

COMMIT;
