ALTER TABLE job_assignments
  ADD COLUMN withdrawal_reason TEXT
    CHECK (withdrawal_reason IS NULL OR (
      status = 'withdrawn'
      AND length(trim(withdrawal_reason)) BETWEEN 1 AND 500
    ));

CREATE INDEX job_occurrences_job_start_idx
  ON job_occurrences (job_id, scheduled_start);

CREATE OR REPLACE FUNCTION withdraw_job_assignment(
  p_occurrence_id UUID,
  p_employee_user_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  target_job_id UUID;
  target RECORD;
BEGIN
  SELECT job_id INTO target_job_id
  FROM job_occurrences
  WHERE id = p_occurrence_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job occurrence not found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM 1 FROM jobs WHERE id = target_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT jo.scheduled_start, jo.job_id, jo.status AS occurrence_status,
         j.status AS job_status
  INTO target
  FROM job_occurrences AS jo
  JOIN jobs AS j ON j.id = jo.job_id
  WHERE jo.id = p_occurrence_id
  FOR UPDATE OF jo;

  IF target.job_status IN ('cancelled', 'completed')
     OR target.occurrence_status IN ('cancelled', 'completed') THEN
    RAISE EXCEPTION 'Job occurrence is not available for withdrawal' USING ERRCODE = '23514';
  END IF;
  IF NOW() > target.scheduled_start - INTERVAL '24 hours' THEN
    RAISE EXCEPTION 'Withdrawal cutoff has passed' USING ERRCODE = '23514';
  END IF;

  UPDATE job_assignments
  SET status = 'withdrawn', withdrawn_at = NOW(), updated_at = NOW()
  WHERE occurrence_id = p_occurrence_id
    AND employee_user_id = p_employee_user_id
    AND status = 'accepted';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active assignment found' USING ERRCODE = 'P0002';
  END IF;

  IF target.occurrence_status = 'filled' THEN
    UPDATE job_occurrences SET status = 'open', updated_at = NOW()
    WHERE id = p_occurrence_id;
  END IF;

  INSERT INTO job_history (job_id, occurrence_id, actor_user_id, event_type)
  VALUES (target.job_id, p_occurrence_id, p_employee_user_id, 'employee_withdrew');
END
$$;
