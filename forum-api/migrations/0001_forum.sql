-- Hitclub forum: accounts, sections, threads and posts.
-- Times are milliseconds since 1970 (UTC).

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL,              -- as the person typed it
  username_key  TEXT    NOT NULL UNIQUE,       -- lowercase, for "is it taken?" and look-ups
  pass_hash     TEXT    NOT NULL,              -- pbkdf2-sha256$<rounds>$<salt>$<hash>; never the password
  role          TEXT    NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'mod', 'admin')),
  artist        INTEGER NOT NULL DEFAULT 0,    -- 1 shows an "Artist" badge (admins set it)
  title         TEXT,                          -- the line under the name on every post
  avatar_url    TEXT,                          -- https address of a picture
  bio           TEXT,
  post_count    INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL,
  last_seen_at  INTEGER,
  banned_until  INTEGER,                       -- NULL: not banned
  ban_reason    TEXT
);

-- Who is logged in where. The browser keeps a random token; only its SHA-256 is stored here.
CREATE TABLE sessions (
  token_hash  TEXT    PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX sessions_user    ON sessions (user_id);
CREATE INDEX sessions_expires ON sessions (expires_at);

-- The forums people post in, grouped under category headings on the forum index.
CREATE TABLE sections (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  slug         TEXT    NOT NULL UNIQUE,        -- in the address: /forum/?s=<slug>
  category     TEXT    NOT NULL,               -- heading on the forum index
  name         TEXT    NOT NULL,
  description  TEXT    NOT NULL DEFAULT '',
  position     INTEGER NOT NULL DEFAULT 0,     -- order on the forum index
  staff_only   INTEGER NOT NULL DEFAULT 0,     -- 1: only mods and admins start threads (anyone can reply)
  thread_count INTEGER NOT NULL DEFAULT 0,
  post_count   INTEGER NOT NULL DEFAULT 0
);

-- Coloured labels in front of thread titles, e.g. [Release].
CREATE TABLE tags (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  slug     TEXT    NOT NULL UNIQUE,
  label    TEXT    NOT NULL,
  color    TEXT    NOT NULL,                   -- background colour, e.g. #c8242b
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE threads (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  section_id    INTEGER NOT NULL REFERENCES sections(id),
  user_id       INTEGER NOT NULL REFERENCES users(id),
  tag_id        INTEGER REFERENCES tags(id) ON DELETE SET NULL,
  title         TEXT    NOT NULL,
  blurb         TEXT,                          -- optional one-line description under the title
  created_at    INTEGER NOT NULL,
  pinned        INTEGER NOT NULL DEFAULT 0,
  locked        INTEGER NOT NULL DEFAULT 0,
  post_count    INTEGER NOT NULL DEFAULT 1,    -- the first post counts too
  view_count    INTEGER NOT NULL DEFAULT 0,
  last_post_id  INTEGER,
  last_post_at  INTEGER NOT NULL,
  last_user_id  INTEGER REFERENCES users(id)
);
CREATE INDEX threads_list   ON threads (section_id, pinned, last_post_at);
CREATE INDEX threads_tag    ON threads (section_id, tag_id, pinned, last_post_at);
CREATE INDEX threads_recent ON threads (section_id, last_post_at);
CREATE INDEX threads_user   ON threads (user_id, created_at);

CREATE TABLE posts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id   INTEGER NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  body        TEXT    NOT NULL,                -- what they typed, BBCode and all; the page turns it into formatting
  created_at  INTEGER NOT NULL,
  edited_at   INTEGER
);
CREATE INDEX posts_thread  ON posts (thread_id, id);
CREATE INDEX posts_user    ON posts (user_id, created_at);
CREATE INDEX posts_created ON posts (created_at);

-- Rate limits: one row per sign-up or failed log-in, erased after a day.
CREATE TABLE hits (
  kind  TEXT    NOT NULL,                      -- 'register', 'login-ip', 'login-user'
  key   TEXT    NOT NULL,                      -- scrambled IP address, or a lowercase username
  at    INTEGER NOT NULL
);
CREATE INDEX hits_lookup ON hits (kind, key, at);
CREATE INDEX hits_at     ON hits (at);

-- Random salt for scrambling IP addresses, made once when the database is set up.
CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
INSERT INTO meta (key, value) VALUES ('ip_salt', lower(hex(randomblob(32))));
