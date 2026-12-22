ALTER TABLE food_posts ADD COLUMN hidden boolean NOT NULL DEFAULT false,
  ADD COLUMN review_version integer NOT NULL DEFAULT 0;

CREATE TABLE food_post_reports (
  id text PRIMARY KEY,
  post_id text NOT NULL REFERENCES food_posts(id) ON DELETE CASCADE,
  reporter_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  decision text CHECK (decision IN ('hide', 'dismiss')),
  reviewed_by text REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  restored_by text REFERENCES users(id) ON DELETE SET NULL,
  restored_at timestamptz,
  UNIQUE(post_id, reporter_id)
);
CREATE INDEX post_reports_queue ON food_post_reports(post_id, decision);
