ALTER TABLE recipes
  ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS verified_by text REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at timestamptz;

CREATE INDEX IF NOT EXISTS recipes_verified
  ON recipes (verified, created_at DESC, id ASC)
  WHERE verified = true;

CREATE TABLE IF NOT EXISTS recipe_comments (
  id text PRIMARY KEY,
  recipe_id text NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  author_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS recipe_comments_recipe_recent
  ON recipe_comments (recipe_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS recipe_ratings (
  recipe_id text NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (recipe_id, user_id)
);
CREATE INDEX IF NOT EXISTS recipe_ratings_recipe
  ON recipe_ratings (recipe_id);
