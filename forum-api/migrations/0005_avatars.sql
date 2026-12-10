-- Profile pictures uploaded from the account page. The page crops and shrinks them to
-- at most 256 × 256 first, so each is roughly 10–30 KB. While someone has one,
-- users.avatar_url holds '/avatars/<user id>/<version>', which the page loads from this API.
CREATE TABLE avatars (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT    NOT NULL,                   -- image/webp or image/jpeg
  data       BLOB    NOT NULL,
  created_at INTEGER NOT NULL                    -- also the version in the address (base 36)
);
