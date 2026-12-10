-- Pictures uploaded into posts. The files themselves are in R2 (the IMAGES bucket) as img/<id>;
-- these rows say who uploaded what, how big it is, and which posts use it.
-- A post shows one as [attach]<id>[/attach].
CREATE TABLE images (
  id         TEXT    PRIMARY KEY,                -- 16 random hex characters
  user_id    INTEGER NOT NULL REFERENCES users(id),
  type       TEXT    NOT NULL,                   -- image/webp, image/jpeg or image/gif
  bytes      INTEGER NOT NULL,
  width      INTEGER NOT NULL,
  height     INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX images_user    ON images (user_id, created_at);
CREATE INDEX images_created ON images (created_at);

-- Which posts show which pictures (a quote of a post shows its pictures too).
-- A picture no post uses is deleted: straight away when its post goes, or by the
-- daily clean-up a day after an upload that never made it into a post.
CREATE TABLE post_images (
  post_id  INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  image_id TEXT    NOT NULL REFERENCES images(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, image_id)
) WITHOUT ROWID;
CREATE INDEX post_images_image ON post_images (image_id);
