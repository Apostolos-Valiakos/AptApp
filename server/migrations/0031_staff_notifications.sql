-- Staff notifications in the app (docs/mobile/ONE_APP_PLAN.md step 6): the
-- staff's own list behind the bell, which kinds each login has switched off,
-- staff phones next to the clients' for phone notifications, and when a
-- waitlist entry was last announced as bookable (so a freed time announces it
-- once).
CREATE TABLE IF NOT EXISTS staff_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(40) NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_staff_notifications_user ON staff_notifications (user_id, created_at DESC);

-- The kinds a login doesn't want (all on by default).
ALTER TABLE users ADD COLUMN IF NOT EXISTS notifications_off TEXT[] NOT NULL DEFAULT '{}';

-- A phone belongs to a client or to a staff login.
ALTER TABLE push_devices ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE push_devices ALTER COLUMN client_id DROP NOT NULL;
ALTER TABLE push_devices DROP CONSTRAINT IF EXISTS push_devices_owner;
ALTER TABLE push_devices ADD CONSTRAINT push_devices_owner CHECK ((client_id IS NULL) <> (user_id IS NULL));
CREATE INDEX IF NOT EXISTS idx_push_devices_user ON push_devices (user_id);

ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS bookable_notified_at TIMESTAMPTZ;
