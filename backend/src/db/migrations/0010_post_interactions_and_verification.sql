ALTER TABLE food_posts
  ADD COLUMN verified boolean NOT NULL DEFAULT false,
  ADD COLUMN verified_by text REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN verified_at timestamptz;

UPDATE food_posts
  SET verified = true,
      verified_by = author_id,
      verified_at = created_at
  WHERE chef_template = true;

CREATE INDEX food_posts_verified ON food_posts (verified, created_at DESC, id DESC)
  WHERE verified = true AND hidden = false;

CREATE TABLE food_post_comments (
  id text PRIMARY KEY,
  post_id text NOT NULL REFERENCES food_posts(id) ON DELETE CASCADE,
  author_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX food_post_comments_post_recent
  ON food_post_comments (post_id, created_at DESC, id DESC);

CREATE TABLE food_post_ratings (
  post_id text NOT NULL REFERENCES food_posts(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX food_post_ratings_post ON food_post_ratings (post_id);
