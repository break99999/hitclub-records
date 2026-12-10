-- The first sections and thread tags. Placeholders: rename, add or remove them
-- with SQL (see forum-api/README.md); the page reads whatever is here.

INSERT INTO sections (slug, category, name, description, position, staff_only) VALUES
  ('announcements', 'Hitclub Records', 'Announcements',   'News from the label.',                         10, 1),
  ('releases',      'Hitclub Records', 'Releases',        'Talk about HCR001 and everything after it.',  20, 0),
  ('artists',       'Hitclub Records', 'The Roster',      'Threads about the artists on the label.',     30, 0),
  ('general',       'Community',       'General',         'Anything music.',                              40, 0),
  ('your-music',    'Community',       'Your Music',      'Share what you''re making. Feedback welcome.', 50, 0),
  ('shows',         'Community',       'Shows & Events',  'Gigs, listening parties, meetups.',            60, 0),
  ('off-topic',     'Community',       'Off-Topic',       'Everything else.',                             70, 0);

INSERT INTO tags (slug, label, color, position) VALUES
  ('news',      'News',      '#c8242b', 10),
  ('release',   'Release',   '#b8862b', 20),
  ('new-music', 'New music', '#3f7d4e', 30),
  ('show',      'Show',      '#2f5f9e', 40),
  ('feedback',  'Feedback',  '#7a4fa3', 50),
  ('question',  'Question',  '#4b5563', 60),
  ('collab',    'Collab',    '#a3477a', 70),
  ('meta',      'Meta',      '#2b2c31', 80);
