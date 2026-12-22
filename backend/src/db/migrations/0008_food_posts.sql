CREATE TABLE food_posts (
  id text PRIMARY KEY,
  author_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content jsonb NOT NULL,
  photo text NOT NULL,
  chef_template boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL
);
CREATE INDEX food_posts_recent ON food_posts (created_at DESC, id DESC);
CREATE INDEX food_posts_author ON food_posts (author_id, created_at DESC, id DESC);
