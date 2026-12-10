-- Optional email addresses, only for resetting a forgotten password. Nobody else sees them.
-- `email` is always an address the person proved is theirs by clicking a link sent to it;
-- `email_pending` is one waiting for that click.
ALTER TABLE users ADD COLUMN email TEXT;          -- lowercase
ALTER TABLE users ADD COLUMN email_pending TEXT;  -- lowercase
CREATE UNIQUE INDEX users_email ON users (email) WHERE email IS NOT NULL;

-- Links sent by email. The email holds a random token; only its SHA-256 is kept here.
CREATE TABLE email_links (
  token_hash  TEXT    PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT    NOT NULL CHECK (kind IN ('confirm', 'reset')),
  email       TEXT    NOT NULL,                -- where it was sent
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX email_links_user ON email_links (user_id, kind);
CREATE INDEX email_links_expires ON email_links (expires_at);
