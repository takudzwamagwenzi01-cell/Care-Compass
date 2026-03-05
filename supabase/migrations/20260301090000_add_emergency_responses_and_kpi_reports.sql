-- Migration: add emergency_responses and kpi_reports tables
-- Date: 2026-03-01

-- Emergency responses: records trigger + response timestamps and metadata
CREATE TABLE IF NOT EXISTS public.emergency_responses (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  event_type text NOT NULL,
  trigger_time timestamptz NOT NULL DEFAULT now(),
  response_time timestamptz,
  responder_id uuid REFERENCES public.nurses(id) ON DELETE SET NULL,
  patient_id uuid REFERENCES public.patients(id) ON DELETE SET NULL,
  ward_id uuid REFERENCES public.wards(id) ON DELETE SET NULL,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_emergency_responses_trigger_time ON public.emergency_responses(trigger_time);
CREATE INDEX IF NOT EXISTS idx_emergency_responses_response_time ON public.emergency_responses(response_time);
CREATE INDEX IF NOT EXISTS idx_emergency_responses_metadata ON public.emergency_responses USING gin (metadata);

-- View to expose computed response duration in milliseconds
CREATE OR REPLACE VIEW public.response_time_stats AS
SELECT
  id,
  event_type,
  trigger_time,
  response_time,
  responder_id,
  patient_id,
  ward_id,
  extract(epoch FROM (response_time - trigger_time)) * 1000 AS response_duration_ms,
  metadata,
  created_at
FROM public.emergency_responses
WHERE response_time IS NOT NULL;

-- KPI reports: daily aggregated KPIs and raw payload for details
CREATE TABLE IF NOT EXISTS public.kpi_reports (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  report_date date NOT NULL,
  avg_response_ms numeric,
  readmission_rate numeric,
  avg_length_of_stay numeric,
  payload jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_kpi_reports_report_date ON public.kpi_reports(report_date);
