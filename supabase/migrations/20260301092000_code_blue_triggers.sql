-- Migration: create triggers to capture emergency responses from code_blue_events
-- Date: 2026-03-01

-- Add source linking columns so we can trace back to originating event
ALTER TABLE IF EXISTS public.emergency_responses
  ADD COLUMN IF NOT EXISTS source_table text,
  ADD COLUMN IF NOT EXISTS source_id uuid;

-- Trigger function to insert a corresponding emergency_responses row on code_blue_events insert
CREATE OR REPLACE FUNCTION public.code_blue_insert_to_emergency()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.emergency_responses (source_table, source_id, event_type, trigger_time, patient_id, ward_id, metadata, created_at)
  VALUES (
    'code_blue_events', NEW.id, 'code_blue', NEW.trigger_time, NEW.patient_id, NEW.ward_id,
    jsonb_build_object('team_members', NEW.team_members, 'outcome', NEW.outcome, 'created_by', NEW.created_by), now()
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_code_blue_insert_emergency ON public.code_blue_events;
CREATE TRIGGER trg_code_blue_insert_emergency
AFTER INSERT ON public.code_blue_events
FOR EACH ROW EXECUTE FUNCTION public.code_blue_insert_to_emergency();

-- Trigger function to update emergency_responses when a code_blue_events row gets a response_time
CREATE OR REPLACE FUNCTION public.code_blue_update_to_emergency()
RETURNS trigger AS $$
BEGIN
  IF (OLD.response_time IS NULL AND NEW.response_time IS NOT NULL) THEN
    UPDATE public.emergency_responses
    SET response_time = NEW.response_time,
        metadata = metadata || jsonb_build_object('response_set_at', NEW.response_time, 'response_updated_by', NEW.created_by)
    WHERE source_table = 'code_blue_events' AND source_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_code_blue_update_emergency ON public.code_blue_events;
CREATE TRIGGER trg_code_blue_update_emergency
AFTER UPDATE ON public.code_blue_events
FOR EACH ROW EXECUTE FUNCTION public.code_blue_update_to_emergency();
