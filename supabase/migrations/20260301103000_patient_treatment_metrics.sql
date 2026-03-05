-- Migration: patient treatment metrics view and RPC
-- Date: 2026-03-01

-- View: per-ward patient treatment aggregates
CREATE OR REPLACE VIEW public.patient_treatment_metrics AS
SELECT
  w.id AS ward_id,
  w.name AS ward_name,
  COALESCE(SUM(CASE WHEN p.discharge_date IS NULL THEN 1 ELSE 0 END), 0) AS current_inpatients,
  COALESCE(SUM(CASE WHEN p.discharge_date IS NOT NULL AND p.discharge_date::date >= now()::date - INTERVAL '7 days' THEN 1 ELSE 0 END), 0) AS discharges_last_7d,
  COALESCE(SUM(CASE WHEN p.admission_date::date >= now()::date - INTERVAL '7 days' THEN 1 ELSE 0 END), 0) AS admissions_last_7d,
  COALESCE(AVG(EXTRACT(epoch FROM (p.discharge_date - p.admission_date)) / 86400) FILTER (WHERE p.discharge_date IS NOT NULL), 0) AS avg_length_of_stay_days,
  jsonb_agg(jsonb_build_object('severity', p.severity, 'count', cnt)) FILTER (WHERE p.severity IS NOT NULL) AS severity_counts
FROM public.wards w
LEFT JOIN public.patients p ON p.ward_id = w.id
LEFT JOIN (
  SELECT ward_id, severity, COUNT(*) AS cnt FROM public.patients GROUP BY ward_id, severity
) s ON s.ward_id = w.id
GROUP BY w.id, w.name;

-- Function: get overall patient treatment metrics for a date range
CREATE OR REPLACE FUNCTION public.get_patient_treatment_metrics(p_start date DEFAULT now() - INTERVAL '30 days', p_end date DEFAULT now())
RETURNS TABLE(
  ward_id uuid,
  ward_name text,
  current_inpatients integer,
  admissions integer,
  discharges integer,
  avg_los_days numeric,
  severity_counts jsonb
) LANGUAGE sql STABLE AS $$
SELECT
  w.id,
  w.name,
  COALESCE(SUM(CASE WHEN p.discharge_date IS NULL THEN 1 ELSE 0 END), 0) AS current_inpatients,
  COALESCE(SUM(CASE WHEN p.admission_date::date BETWEEN p_start AND p_end THEN 1 ELSE 0 END), 0) AS admissions,
  COALESCE(SUM(CASE WHEN p.discharge_date IS NOT NULL AND p.discharge_date::date BETWEEN p_start AND p_end THEN 1 ELSE 0 END), 0) AS discharges,
  COALESCE(AVG(EXTRACT(epoch FROM (p.discharge_date - p.admission_date)) / 86400) FILTER (WHERE p.discharge_date IS NOT NULL AND p.discharge_date::date BETWEEN p_start AND p_end), 0) AS avg_los_days,
  jsonb_object_agg(p.severity, cnt) FILTER (WHERE p.severity IS NOT NULL) AS severity_counts
FROM public.wards w
LEFT JOIN (
  SELECT *, 1 as helper FROM public.patients
) p ON p.ward_id = w.id
LEFT JOIN (
  SELECT ward_id, severity, COUNT(*) as cnt FROM public.patients GROUP BY ward_id, severity
) sc ON sc.ward_id = w.id
GROUP BY w.id, w.name;
$$;

GRANT EXECUTE ON FUNCTION public.get_patient_treatment_metrics(date, date) TO authenticated;
