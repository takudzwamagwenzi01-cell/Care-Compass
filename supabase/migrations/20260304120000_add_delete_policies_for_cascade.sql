-- Add RLS policies to allow admin deletion of alerts and code blue events
-- This is needed for cascade deletion when deleting patient records

-- Allow admins to delete alerts (for patient cascade delete)
CREATE POLICY "Admin deletes alerts" ON public.alerts FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Allow admins to delete code blue events (for patient cascade delete)
CREATE POLICY "Admin deletes code blue" ON public.code_blue_events FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Allow admins to delete emergency responses (if exists)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'emergency_responses') THEN
    EXECUTE 'CREATE POLICY "Admin deletes emergency responses" ON public.emergency_responses FOR DELETE TO authenticated USING (public.has_role(auth.uid(), ''admin''))';
  END IF;
EXCEPTION WHEN duplicate_object THEN
  NULL;
END;
$$;
