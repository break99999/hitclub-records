-- The sections as the label wants them (2026-12-10), replacing the placeholders of 0002.
-- The live forum had no threads yet; on a database that has some, threads in a
-- section that goes away move to the closest new one, and the counts are redone.

-- The Roster goes. Its threads move to Music.
UPDATE threads SET section_id = (SELECT id FROM sections WHERE slug = 'your-music')
  WHERE section_id = (SELECT id FROM sections WHERE slug = 'artists');
DELETE FROM sections WHERE slug = 'artists';

-- General's threads move to General/Off-Topic; the General section itself becomes The Scene.
UPDATE threads SET section_id = (SELECT id FROM sections WHERE slug = 'off-topic')
  WHERE section_id = (SELECT id FROM sections WHERE slug = 'general');

UPDATE sections SET description = '' WHERE slug IN ('announcements', 'releases');

UPDATE sections SET slug = 'scene', name = 'The Scene',
  description = 'Scene news, drama, discourse, lore.', position = 40
  WHERE slug = 'general';
UPDATE sections SET slug = 'music', name = 'Music',
  description = 'Talk about music/artists, advertise your own music, ask for production help, etc.', position = 50
  WHERE slug = 'your-music';
UPDATE sections SET slug = 'irl', name = 'IRL',
  description = 'Shows, events, etc.', position = 60
  WHERE slug = 'shows';
UPDATE sections SET name = 'General/Off-Topic',
  description = 'Everything else.', position = 70
  WHERE slug = 'off-topic';

UPDATE sections SET
  thread_count = (SELECT COUNT(*) FROM threads t WHERE t.section_id = sections.id),
  post_count   = (SELECT COALESCE(SUM(post_count), 0) FROM threads t WHERE t.section_id = sections.id);
