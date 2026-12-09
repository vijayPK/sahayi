SET LOCAL search_path TO public, extensions;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN
    RAISE EXCEPTION 'PostGIS is not enabled. Enable it from Supabase Dashboard > Database > Extensions.';
  END IF;
END
$$;

CREATE TABLE user_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  place_name TEXT,
  profile_image_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE employee_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  location geography(Point, 4326),
  availability_status TEXT NOT NULL DEFAULT 'unavailable'
    CHECK (availability_status IN ('available', 'unavailable')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX employee_profiles_location_gist
  ON employee_profiles USING GIST (location);

CREATE TABLE job_categories (
  slug TEXT PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE employee_categories (
  employee_user_id UUID NOT NULL REFERENCES employee_profiles(user_id) ON DELETE CASCADE,
  category_slug TEXT NOT NULL REFERENCES job_categories(slug) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (employee_user_id, category_slug)
);

CREATE INDEX employee_categories_category_idx
  ON employee_categories (category_slug, employee_user_id);

CREATE TABLE jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poster_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  category_slug TEXT NOT NULL REFERENCES job_categories(slug) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  description TEXT NOT NULL CHECK (length(trim(description)) > 0),
  address TEXT NOT NULL CHECK (length(trim(address)) > 0),
  area_name TEXT,
  location geography(Point, 4326) NOT NULL,
  required_employees INTEGER NOT NULL CHECK (required_employees > 0),
  job_type TEXT NOT NULL CHECK (job_type IN ('one_time', 'daily', 'periodic')),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'paused', 'cancelled', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX jobs_location_gist ON jobs USING GIST (location);
CREATE INDEX jobs_category_status_idx ON jobs (category_slug, status);
CREATE INDEX jobs_poster_idx ON jobs (poster_user_id, created_at DESC);

CREATE TABLE job_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
  frequency TEXT NOT NULL CHECK (frequency IN ('daily', 'weekly', 'monthly')),
  interval_count SMALLINT NOT NULL DEFAULT 1 CHECK (interval_count > 0),
  days_of_week SMALLINT[] NOT NULL DEFAULT '{}'
    CHECK (array_position(days_of_week, NULL) IS NULL
      AND days_of_week <@ ARRAY[0, 1, 2, 3, 4, 5, 6]::SMALLINT[]),
  starts_on DATE NOT NULL,
  ends_on DATE CHECK (ends_on IS NULL OR ends_on >= starts_on),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  time_zone TEXT NOT NULL DEFAULT 'UTC',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time)
);

CREATE TABLE job_occurrences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE RESTRICT,
  scheduled_start TIMESTAMPTZ NOT NULL,
  scheduled_end TIMESTAMPTZ NOT NULL,
  required_employees INTEGER NOT NULL CHECK (required_employees > 0),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'filled', 'cancelled', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (scheduled_end > scheduled_start),
  UNIQUE (job_id, scheduled_start)
);

CREATE INDEX job_occurrences_open_schedule_idx
  ON job_occurrences (scheduled_start, job_id)
  WHERE status IN ('open', 'filled');

CREATE TABLE job_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  occurrence_id UUID NOT NULL REFERENCES job_occurrences(id) ON DELETE RESTRICT,
  employee_user_id UUID NOT NULL REFERENCES employee_profiles(user_id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'accepted'
    CHECK (status IN ('accepted', 'withdrawn', 'cancelled', 'completed')),
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  withdrawn_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((status = 'withdrawn') = (withdrawn_at IS NOT NULL)),
  UNIQUE (occurrence_id, employee_user_id)
);

CREATE INDEX job_assignments_accepted_idx
  ON job_assignments (occurrence_id)
  WHERE status = 'accepted';
CREATE INDEX job_assignments_employee_idx
  ON job_assignments (employee_user_id, status);

CREATE TABLE job_completion_confirmations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  occurrence_id UUID NOT NULL REFERENCES job_occurrences(id) ON DELETE RESTRICT,
  confirmer_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  confirmer_role TEXT NOT NULL CHECK (confirmer_role IN ('job_poster', 'employee')),
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (occurrence_id, confirmer_role, confirmer_user_id)
);

CREATE UNIQUE INDEX job_completion_poster_once_idx
  ON job_completion_confirmations (occurrence_id)
  WHERE confirmer_role = 'job_poster';

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notification_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  reference_type TEXT,
  reference_id UUID,
  read_at TIMESTAMPTZ,
  push_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (push_status IN ('pending', 'sent', 'failed', 'not_applicable')),
  push_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX notifications_recipient_unread_idx
  ON notifications (recipient_user_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE TABLE device_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_token TEXT NOT NULL UNIQUE,
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX device_tokens_user_active_idx ON device_tokens (user_id) WHERE active;

CREATE TABLE job_history (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE RESTRICT,
  occurrence_id UUID REFERENCES job_occurrences(id) ON DELETE RESTRICT,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX job_history_job_idx ON job_history (job_id, created_at DESC);
CREATE INDEX job_history_occurrence_idx ON job_history (occurrence_id, created_at DESC);

CREATE TABLE verification_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('email_verification', 'password_reset')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (expires_at > created_at)
);

CREATE INDEX verification_tokens_user_purpose_idx
  ON verification_tokens (user_id, purpose, expires_at DESC);

CREATE TABLE admin_configurations (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_completion_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE device_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE verification_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_configurations ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION validate_published_job()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  schedule_frequency TEXT;
BEGIN
  IF NEW.status <> 'published' THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM user_roles AS ur
    JOIN roles AS r ON r.id = ur.role_id
    JOIN users AS u ON u.id = ur.user_id
    WHERE ur.user_id = NEW.poster_user_id
      AND r.name = 'job_poster'
      AND u.active
  ) THEN
    RAISE EXCEPTION 'An active job poster role is required to publish a job' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM job_categories
    WHERE slug = NEW.category_slug AND is_active
  ) THEN
    RAISE EXCEPTION 'An active job category is required to publish a job' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM job_occurrences WHERE job_id = NEW.id) THEN
    RAISE EXCEPTION 'A published job must have at least one occurrence' USING ERRCODE = '23514';
  END IF;

  SELECT frequency INTO schedule_frequency
  FROM job_schedules
  WHERE job_id = NEW.id AND active;

  IF NEW.job_type = 'one_time'
     AND EXISTS (SELECT 1 FROM job_schedules WHERE job_id = NEW.id) THEN
    RAISE EXCEPTION 'One-time jobs cannot have a recurring schedule' USING ERRCODE = '23514';
  ELSIF NEW.job_type = 'daily' AND schedule_frequency IS DISTINCT FROM 'daily' THEN
    RAISE EXCEPTION 'Daily jobs require an active daily schedule' USING ERRCODE = '23514';
  ELSIF NEW.job_type = 'periodic'
        AND (schedule_frequency IS NULL OR schedule_frequency NOT IN ('weekly', 'monthly')) THEN
    RAISE EXCEPTION 'Periodic jobs require an active weekly or monthly schedule' USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER jobs_require_schedule_when_published
AFTER INSERT OR UPDATE ON jobs
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION validate_published_job();

CREATE OR REPLACE FUNCTION enforce_occurrence_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  target RECORD;
  accepted_count BIGINT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.occurrence_id IS DISTINCT FROM OLD.occurrence_id
       OR NEW.employee_user_id IS DISTINCT FROM OLD.employee_user_id THEN
      RAISE EXCEPTION 'Assignment identity cannot be changed' USING ERRCODE = '23514';
    END IF;
    IF OLD.status IN ('withdrawn', 'cancelled', 'completed')
       AND NEW.status <> OLD.status THEN
      RAISE EXCEPTION 'A terminal assignment state cannot be changed' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'accepted' AND NEW.status = 'accepted' THEN
      RETURN NEW;
    END IF;
    IF OLD.status <> 'accepted' AND NEW.status = 'accepted' THEN
      RAISE EXCEPTION 'An existing assignment cannot be reactivated' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW.status <> 'accepted' THEN
    RETURN NEW;
  END IF;

  SELECT jo.required_employees, jo.status AS occurrence_status,
         jo.scheduled_start, j.status AS job_status
  INTO target
  FROM job_occurrences AS jo
  JOIN jobs AS j ON j.id = jo.job_id
  WHERE jo.id = NEW.occurrence_id
  FOR UPDATE OF jo;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job occurrence not found' USING ERRCODE = 'P0002';
  END IF;
  IF target.occurrence_status <> 'open'
     OR target.job_status <> 'published'
     OR target.scheduled_start <= NOW() THEN
    RAISE EXCEPTION 'Job occurrence is not available' USING ERRCODE = '23514';
  END IF;

  SELECT count(*) INTO accepted_count
  FROM job_assignments
  WHERE occurrence_id = NEW.occurrence_id AND status = 'accepted';
  IF accepted_count >= target.required_employees THEN
    RAISE EXCEPTION 'No vacancies remain' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END
$$;

CREATE TRIGGER job_assignments_enforce_capacity
BEFORE INSERT OR UPDATE ON job_assignments
FOR EACH ROW
EXECUTE FUNCTION enforce_occurrence_capacity();

CREATE OR REPLACE FUNCTION accept_job_occurrence(
  p_occurrence_id UUID,
  p_employee_user_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  target RECORD;
  accepted_count BIGINT;
  assignment_id UUID;
BEGIN
  SELECT jo.required_employees, jo.status, jo.scheduled_start,
         j.id AS job_id, j.poster_user_id, j.category_slug, j.status AS job_status
  INTO target
  FROM job_occurrences AS jo
  JOIN jobs AS j ON j.id = jo.job_id
  WHERE jo.id = p_occurrence_id
  FOR UPDATE OF jo;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job occurrence not found' USING ERRCODE = 'P0002';
  END IF;
  IF target.status <> 'open' OR target.job_status <> 'published'
     OR target.scheduled_start <= NOW() THEN
    RAISE EXCEPTION 'Job occurrence is not available' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM employee_profiles AS ep
    JOIN users AS u ON u.id = ep.user_id
    WHERE ep.user_id = p_employee_user_id
      AND ep.availability_status = 'available'
      AND u.active
  ) OR NOT EXISTS (
    SELECT 1 FROM user_roles AS ur
    JOIN roles AS r ON r.id = ur.role_id
    WHERE ur.user_id = p_employee_user_id AND r.name = 'employee'
  ) OR NOT EXISTS (
    SELECT 1 FROM employee_categories AS ec
    WHERE ec.employee_user_id = p_employee_user_id
      AND ec.category_slug = target.category_slug
  ) THEN
    RAISE EXCEPTION 'Employee is not eligible for this job' USING ERRCODE = '23514';
  END IF;

  SELECT count(*) INTO accepted_count
  FROM job_assignments
  WHERE occurrence_id = p_occurrence_id AND status = 'accepted';
  IF accepted_count >= target.required_employees THEN
    RAISE EXCEPTION 'No vacancies remain' USING ERRCODE = '23514';
  END IF;

  INSERT INTO job_assignments (occurrence_id, employee_user_id)
  VALUES (p_occurrence_id, p_employee_user_id)
  ON CONFLICT (occurrence_id, employee_user_id) DO NOTHING
  RETURNING id INTO assignment_id;
  IF assignment_id IS NULL THEN
    RAISE EXCEPTION 'Employee already has an assignment for this occurrence' USING ERRCODE = '23505';
  END IF;

  accepted_count := accepted_count + 1;
  IF accepted_count >= target.required_employees THEN
    UPDATE job_occurrences SET status = 'filled', updated_at = NOW()
    WHERE id = p_occurrence_id;
  END IF;

  INSERT INTO job_history (job_id, occurrence_id, actor_user_id, event_type)
  VALUES (target.job_id, p_occurrence_id, p_employee_user_id, 'employee_accepted');
  RETURN assignment_id;
END
$$;

CREATE OR REPLACE FUNCTION withdraw_job_assignment(
  p_occurrence_id UUID,
  p_employee_user_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  target RECORD;
BEGIN
  SELECT jo.scheduled_start, jo.job_id, jo.status
  INTO target
  FROM job_occurrences AS jo
  WHERE jo.id = p_occurrence_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job occurrence not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOW() > target.scheduled_start - INTERVAL '24 hours' THEN
    RAISE EXCEPTION 'Withdrawal is only allowed at least 24 hours before the job' USING ERRCODE = '23514';
  END IF;

  UPDATE job_assignments
  SET status = 'withdrawn', withdrawn_at = NOW(), updated_at = NOW()
  WHERE occurrence_id = p_occurrence_id
    AND employee_user_id = p_employee_user_id
    AND status = 'accepted';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active assignment found' USING ERRCODE = 'P0002';
  END IF;

  IF target.status = 'filled' THEN
    UPDATE job_occurrences SET status = 'open', updated_at = NOW()
    WHERE id = p_occurrence_id;
  END IF;
  INSERT INTO job_history (job_id, occurrence_id, actor_user_id, event_type)
  VALUES (target.job_id, p_occurrence_id, p_employee_user_id, 'employee_withdrew');
END
$$;

CREATE OR REPLACE FUNCTION confirm_job_completion(
  p_occurrence_id UUID,
  p_confirmer_user_id UUID,
  p_confirmer_role TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  target RECORD;
  all_confirmed BOOLEAN;
BEGIN
  SELECT jo.job_id, jo.status, j.poster_user_id
  INTO target
  FROM job_occurrences AS jo
  JOIN jobs AS j ON j.id = jo.job_id
  WHERE jo.id = p_occurrence_id
  FOR UPDATE OF jo;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job occurrence not found' USING ERRCODE = 'P0002';
  END IF;
  IF target.status NOT IN ('filled', 'completed') THEN
    RAISE EXCEPTION 'Job occurrence is not ready for completion confirmation' USING ERRCODE = '23514';
  END IF;

  IF p_confirmer_role = 'job_poster' THEN
    IF p_confirmer_user_id <> target.poster_user_id THEN
      RAISE EXCEPTION 'Only the job poster can provide this confirmation' USING ERRCODE = '42501';
    END IF;
  ELSIF p_confirmer_role = 'employee' THEN
    IF NOT EXISTS (
      SELECT 1 FROM job_assignments
      WHERE occurrence_id = p_occurrence_id
        AND employee_user_id = p_confirmer_user_id
        AND status IN ('accepted', 'completed')
    ) THEN
      RAISE EXCEPTION 'Only an assigned employee can provide this confirmation' USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'Invalid confirmation role' USING ERRCODE = '22023';
  END IF;

  INSERT INTO job_completion_confirmations (
    occurrence_id, confirmer_user_id, confirmer_role
  ) VALUES (
    p_occurrence_id, p_confirmer_user_id, p_confirmer_role
  );

  INSERT INTO job_history (job_id, occurrence_id, actor_user_id, event_type)
  VALUES (target.job_id, p_occurrence_id, p_confirmer_user_id, 'completion_confirmed');

  SELECT EXISTS (
    SELECT 1 FROM job_completion_confirmations
    WHERE occurrence_id = p_occurrence_id AND confirmer_role = 'job_poster'
  ) AND EXISTS (
    SELECT 1 FROM job_assignments
    WHERE occurrence_id = p_occurrence_id AND status IN ('accepted', 'completed')
  ) AND NOT EXISTS (
    SELECT 1
    FROM job_assignments AS ja
    LEFT JOIN job_completion_confirmations AS jc
      ON jc.occurrence_id = ja.occurrence_id
      AND jc.confirmer_user_id = ja.employee_user_id
      AND jc.confirmer_role = 'employee'
    WHERE ja.occurrence_id = p_occurrence_id
      AND ja.status IN ('accepted', 'completed')
      AND jc.id IS NULL
  ) INTO all_confirmed;

  IF all_confirmed THEN
    UPDATE job_occurrences SET status = 'completed', updated_at = NOW()
    WHERE id = p_occurrence_id;
    UPDATE job_assignments SET status = 'completed', updated_at = NOW()
    WHERE occurrence_id = p_occurrence_id AND status = 'accepted';
    UPDATE jobs SET status = 'completed', updated_at = NOW()
    WHERE id = target.job_id
      AND NOT EXISTS (
        SELECT 1 FROM job_schedules
        WHERE job_id = target.job_id AND active
      )
      AND NOT EXISTS (
        SELECT 1 FROM job_occurrences
        WHERE job_id = target.job_id AND status <> 'completed'
      );
  END IF;

  RETURN all_confirmed;
END
$$;

CREATE OR REPLACE FUNCTION find_nearby_job_occurrences(
  p_employee_user_id UUID,
  p_radius_km INTEGER DEFAULT 5
)
RETURNS TABLE (
  occurrence_id UUID,
  job_id UUID,
  title TEXT,
  description TEXT,
  category_slug TEXT,
  area_name TEXT,
  scheduled_start TIMESTAMPTZ,
  scheduled_end TIMESTAMPTZ,
  required_employees INTEGER,
  accepted_employees BIGINT,
  available_positions BIGINT,
  distance_km NUMERIC
)
LANGUAGE plpgsql
STABLE
SET search_path = public, extensions
AS $$
BEGIN
  IF p_radius_km NOT IN (5, 10, 20, 30) THEN
    RAISE EXCEPTION 'Radius must be 5, 10, 20, or 30 km' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM employee_profiles
    WHERE user_id = p_employee_user_id AND location IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Employee location is required' USING ERRCODE = '23514';
  END IF;

  RETURN QUERY
  SELECT jo.id,
         j.id,
         j.title,
         j.description,
         j.category_slug,
         j.area_name,
         jo.scheduled_start,
         jo.scheduled_end,
         jo.required_employees,
         counts.accepted_count,
         jo.required_employees::BIGINT - counts.accepted_count,
         round((ST_Distance(j.location, ep.location) / 1000.0)::NUMERIC, 1)
  FROM employee_profiles AS ep
  JOIN employee_categories AS ec ON ec.employee_user_id = ep.user_id
  JOIN jobs AS j ON j.category_slug = ec.category_slug
  JOIN job_categories AS jc
    ON jc.slug = j.category_slug AND jc.is_active
  JOIN job_occurrences AS jo ON jo.job_id = j.id
  CROSS JOIN LATERAL (
    SELECT count(*) AS accepted_count
    FROM job_assignments AS ja
    WHERE ja.occurrence_id = jo.id AND ja.status = 'accepted'
  ) AS counts
  WHERE ep.user_id = p_employee_user_id
    AND ep.availability_status = 'available'
    AND j.status = 'published'
    AND jo.status = 'open'
    AND jo.scheduled_start > NOW()
    AND counts.accepted_count < jo.required_employees
    AND ST_DWithin(j.location, ep.location, p_radius_km * 1000)
  ORDER BY jo.scheduled_start, ST_Distance(j.location, ep.location);
END
$$;

REVOKE EXECUTE ON FUNCTION accept_job_occurrence(UUID, UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION withdraw_job_assignment(UUID, UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION confirm_job_completion(UUID, UUID, TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION find_nearby_job_occurrences(UUID, INTEGER) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION validate_published_job() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION enforce_occurrence_capacity() FROM PUBLIC;
