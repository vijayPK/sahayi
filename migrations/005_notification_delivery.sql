ALTER TABLE notifications
  ADD COLUMN dedupe_key TEXT,
  ADD COLUMN occurrence_id UUID REFERENCES job_occurrences(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX notifications_recipient_dedupe_idx
  ON notifications (recipient_user_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

UPDATE notifications
SET push_status = 'not_applicable'
WHERE push_status = 'pending';

ALTER TABLE job_schedules
  ADD COLUMN last_generated_at TIMESTAMPTZ,
  ADD COLUMN last_generated_through DATE;

ALTER TABLE device_tokens
  DROP CONSTRAINT IF EXISTS device_tokens_device_token_key,
  DROP CONSTRAINT IF EXISTS device_tokens_platform_check,
  ADD COLUMN token_hash TEXT,
  ADD COLUMN token_hint TEXT,
  ADD COLUMN token_encrypted_at TIMESTAMPTZ,
  ADD COLUMN device_identifier TEXT,
  ADD COLUMN app_version TEXT,
  ADD COLUMN description TEXT,
  ADD COLUMN deactivated_at TIMESTAMPTZ,
  ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD CONSTRAINT device_tokens_platform_check CHECK (platform IN ('android', 'ios', 'web'));

CREATE UNIQUE INDEX device_tokens_token_hash_idx
  ON device_tokens (token_hash)
  WHERE token_hash IS NOT NULL;

CREATE INDEX device_tokens_registration_idx
  ON device_tokens (user_id, device_identifier)
  WHERE active AND device_identifier IS NOT NULL;

CREATE TABLE notification_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_token_id UUID REFERENCES device_tokens(id) ON DELETE SET NULL,
  channel TEXT NOT NULL DEFAULT 'fcm' CHECK (channel = 'fcm'),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'expired')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  last_attempt_at TIMESTAMPTZ,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_at TIMESTAMPTZ,
  worker_id TEXT,
  provider_message_id TEXT,
  error_category TEXT
    CHECK (error_category IS NULL OR error_category IN (
      'invalid_token', 'invalid_payload', 'provider_unavailable',
      'provider_error', 'retry_limit_exceeded', 'device_deactivated'
    )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (notification_id, device_token_id, channel)
);

CREATE INDEX notification_deliveries_pending_idx
  ON notification_deliveries (next_retry_at, created_at)
  WHERE status = 'pending';

CREATE INDEX notification_deliveries_stale_idx
  ON notification_deliveries (locked_at)
  WHERE status = 'processing';

ALTER TABLE notification_deliveries ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION deactivate_device_deliveries()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  affected_notifications UUID[];
BEGIN
  IF (OLD.active AND NOT NEW.active)
     OR OLD.user_id IS DISTINCT FROM NEW.user_id THEN
    WITH changed AS (
      UPDATE notification_deliveries
      SET status = 'failed',
          error_category = 'device_deactivated',
          locked_at = NULL,
          worker_id = NULL,
          updated_at = NOW()
      WHERE device_token_id = NEW.id
        AND recipient_user_id = OLD.user_id
        AND status = 'pending'
      RETURNING notification_id
    )
    SELECT array_agg(DISTINCT notification_id)
    INTO affected_notifications
    FROM changed;

    IF affected_notifications IS NOT NULL THEN
      UPDATE notifications AS n
      SET push_status = CASE
            WHEN EXISTS (
              SELECT 1 FROM notification_deliveries AS d
              WHERE d.notification_id = n.id
                AND d.status IN ('pending', 'processing')
            ) THEN 'pending'
            WHEN EXISTS (
              SELECT 1 FROM notification_deliveries AS d
              WHERE d.notification_id = n.id AND d.status = 'sent'
            ) THEN 'sent'
            ELSE 'failed'
          END,
          push_sent_at = CASE
            WHEN EXISTS (
              SELECT 1 FROM notification_deliveries AS d
              WHERE d.notification_id = n.id AND d.status = 'sent'
            ) THEN COALESCE(n.push_sent_at, NOW())
            ELSE n.push_sent_at
          END
      WHERE n.id = ANY(affected_notifications);
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER device_tokens_deactivate_deliveries
AFTER UPDATE OF active, user_id ON device_tokens
FOR EACH ROW
EXECUTE FUNCTION deactivate_device_deliveries();

CREATE FUNCTION enqueue_notification_deliveries()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  queued_count INTEGER;
BEGIN
  INSERT INTO notification_deliveries (
    notification_id, recipient_user_id, device_token_id, channel
  )
  SELECT NEW.id, NEW.recipient_user_id, dt.id, 'fcm'
  FROM device_tokens AS dt
  WHERE dt.user_id = NEW.recipient_user_id
    AND dt.active
    AND dt.token_hash IS NOT NULL
  ON CONFLICT (notification_id, device_token_id, channel) DO NOTHING;

  GET DIAGNOSTICS queued_count = ROW_COUNT;
  UPDATE notifications
  SET push_status = CASE WHEN queued_count > 0 THEN 'pending' ELSE 'not_applicable' END
  WHERE id = NEW.id;
  RETURN NEW;
END
$$;

CREATE TRIGGER notifications_enqueue_fcm_delivery
AFTER INSERT ON notifications
FOR EACH ROW
EXECUTE FUNCTION enqueue_notification_deliveries();
