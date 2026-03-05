-- Migration: functions for KPI refresh and auto-escalation
-- Date: 2026-03-01

-- Function: refresh_kpi_reports(report_date date DEFAULT current_date)
CREATE OR REPLACE FUNCTION public.refresh_kpi_reports(p_report_date date DEFAULT current_date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  avg_resp numeric;
  avg_los numeric;
  readm numeric := NULL;
BEGIN
  -- Average response time (ms) for responses in the last 24 hours
  SELECT AVG(response_duration_ms) INTO avg_resp FROM public.response_time_stats WHERE created_at::date = p_report_date;

  -- Average length of stay (days) for patients discharged on the report date
  SELECT AVG(EXTRACT(epoch FROM (discharge_date - admission_date)) / 86400) INTO avg_los
  FROM public.patients
  WHERE discharge_date IS NOT NULL AND discharge_date::date = p_report_date;

  -- Placeholder for readmission rate — requires admissions history; set NULL for now
  readm := NULL;

  -- Upsert into kpi_reports
  INSERT INTO public.kpi_reports (report_date, avg_response_ms, readmission_rate, avg_length_of_stay, payload, created_at)
  VALUES (p_report_date, avg_resp, readm, avg_los, jsonb_build_object('generated_by', 'refresh_kpi_reports', 'generated_at', now()), now())
  ON CONFLICT (report_date) DO UPDATE
  SET avg_response_ms = EXCLUDED.avg_response_ms,
      readmission_rate = EXCLUDED.readmission_rate,
      avg_length_of_stay = EXCLUDED.avg_length_of_stay,
      payload = EXCLUDED.payload,
      created_at = EXCLUDED.created_at;
END;
$$;

-- Function: escalate_overdue_code_blue(threshold_minutes integer DEFAULT 5)
CREATE OR REPLACE FUNCTION public.escalate_overdue_code_blue(threshold_minutes integer DEFAULT 5)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  rec RECORD;
  alert_msg text;
BEGIN
  FOR rec IN
    SELECT e.id, e.patient_id, e.ward_id, e.trigger_time
    FROM public.code_blue_events e
    WHERE e.response_time IS NULL AND e.trigger_time <= now() - (threshold_minutes || ' minutes')::interval
  LOOP
    alert_msg := format('Auto-escalation: Code Blue %s in ward %s (triggered at %s)', rec.id, COALESCE(rec.ward_id::text, 'unknown'), rec.trigger_time::text);

    -- Avoid duplicate alerts for same event
    IF NOT EXISTS (SELECT 1 FROM public.alerts a WHERE a.message = alert_msg) THEN
      INSERT INTO public.alerts (alert_type, message, ward_id, acknowledged, created_at)
      VALUES ('critical', alert_msg, rec.ward_id, false, now());
    END IF;
  END LOOP;
END;
$$;

-- Grant execute to authenticated (optional)
GRANT EXECUTE ON FUNCTION public.refresh_kpi_reports(date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escalate_overdue_code_blue(integer) TO authenticated;
