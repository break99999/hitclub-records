-- The thread tags as the label wants them (2026-12-10), replacing the placeholders of 0002:
-- News, Music, Lore, Show, Feedback, Question, Collab, Meta.

-- "New music" becomes "Music"; threads that had it keep it.
UPDATE tags SET slug = 'music', label = 'Music', position = 20 WHERE slug = 'new-music';

-- "Release" goes (threads that had it lose their tag); "Lore" is new.
DELETE FROM tags WHERE slug = 'release';
INSERT INTO tags (slug, label, color, position) VALUES ('lore', 'Lore', '#b8862b', 30);
