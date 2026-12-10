/* Pictures in posts: uploading, serving, and deleting the ones no post uses any more.
 *
 * The editor uploads a picture (still pictures already shrunk by the page, GIFs as they are)
 * and puts [attach]<id>[/attach] into the post. The file is in R2 (env.IMAGES) as img/<id>;
 * the images table says who uploaded it, and post_images which posts show it.
 */

import { DAY, HOUR, fail, readBytes, imageInfo } from './lib.js';
import { requirePoster, isStaff } from './accounts.js';

const IMAGE_MAX_BYTES = 4 * 1024 * 1024;       // GIFs can be this big; the page shrinks others well below it
const IMAGE_MAX_SIDE = 2048;
const IMAGES_PER_HOUR = 30;                     // per person (staff aren't limited)
const STORAGE_PER_PERSON = 500 * 1024 * 1024;
const STORAGE_ALL = 9 * 1024 * 1024 * 1024;     // stays inside R2's free 10 GB
export const IMAGES_PER_POST = 20;

const ATTACH_RE = /\[attach\]\s*([a-f0-9]{16})\s*\[\/attach\]/gi;
const key = (id) => 'img/' + id;

// The pictures a post shows, each once.
export function imagesIn(body) {
  const ids = [...new Set([...String(body).matchAll(ATTACH_RE)].map((m) => m[1].toLowerCase()))];
  if (ids.length > IMAGES_PER_POST) fail(400, `A post can have ${IMAGES_PER_POST} pictures at most.`);
  return ids;
}

// Statement that records which pictures a post shows. With no post id it uses the post
// the same batch just added (last_insert_rowid(): later UPDATEs and SELECTs don't change it,
// and post_images has no rowid of its own).
export function linkImages(DB, ids, postId) {
  return DB.prepare(`INSERT OR IGNORE INTO post_images (post_id, image_id)
      SELECT ${postId == null ? 'last_insert_rowid()' : '?2'}, id FROM images WHERE id IN (SELECT value FROM json_each(?1))`)
    .bind(JSON.stringify(ids), ...(postId == null ? [] : [postId]));
}

// The pictures these posts show (before they're deleted or edited).
export async function imagesOfPosts(DB, postIds) {
  if (!postIds.length) return [];
  const rows = await DB.prepare('SELECT DISTINCT image_id FROM post_images WHERE post_id IN (SELECT value FROM json_each(?1))')
    .bind(JSON.stringify(postIds)).all();
  return rows.results.map((r) => r.image_id);
}

// Of these pictures, deletes the ones no post shows any more (files and rows).
export async function dropUnused(env, ids) {
  if (!ids.length) return 0;
  const rows = await env.DB.prepare(`SELECT id FROM images WHERE id IN (SELECT value FROM json_each(?1))
      AND NOT EXISTS (SELECT 1 FROM post_images p WHERE p.image_id = images.id)`).bind(JSON.stringify(ids)).all();
  return remove(env, rows.results.map((r) => r.id));
}

// Deletes these pictures whatever uses them (spam clean-up).
export async function remove(env, ids) {
  if (!ids.length) return 0;
  for (let i = 0; i < ids.length; i += 1000) await env.IMAGES.delete(ids.slice(i, i + 1000).map(key));
  const list = JSON.stringify(ids);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM post_images WHERE image_id IN (SELECT value FROM json_each(?1))').bind(list),
    env.DB.prepare('DELETE FROM images WHERE id IN (SELECT value FROM json_each(?1))').bind(list),
  ]);
  return ids.length;
}

// Daily: uploads that never made it into a post (or whose post went) after a day.
export async function cleanUp(env, now) {
  const rows = await env.DB.prepare(`SELECT id FROM images WHERE created_at < ?1
      AND NOT EXISTS (SELECT 1 FROM post_images p WHERE p.image_id = images.id) LIMIT 1000`).bind(now - DAY).all();
  return remove(env, rows.results.map((r) => r.id));
}

/* ---------------- routes ---------------- */

// POST /images, the picture itself as the body.
export async function upload(c) {
  const user = requirePoster(c);
  const bytes = await readBytes(c.request, IMAGE_MAX_BYTES);
  const info = imageInfo(bytes);
  if (!info) fail(415, 'That picture couldn’t be used. Try a JPEG, PNG or GIF.');
  if (!info.width || !info.height || info.width > IMAGE_MAX_SIDE || info.height > IMAGE_MAX_SIDE) {
    fail(400, `Pictures can be ${IMAGE_MAX_SIDE} × ${IMAGE_MAX_SIDE} pixels at most.`);
  }

  const DB = c.env.DB;
  const seen = await DB.prepare(`SELECT
      (SELECT COUNT(*) FROM hits WHERE kind = 'image' AND key = ?1 AND at > ?2) AS recent,
      (SELECT COALESCE(SUM(bytes), 0) FROM images WHERE user_id = ?3) AS mine,
      (SELECT COALESCE(SUM(bytes), 0) FROM images) AS everyone`).bind(String(user.id), c.now - HOUR, user.id).first();
  if (!isStaff(user) && seen.recent >= IMAGES_PER_HOUR) fail(429, 'You’ve uploaded a lot of pictures this hour. Try again later.');
  if (seen.mine + bytes.length > STORAGE_PER_PERSON) fail(403, 'You’ve used up your space for pictures.');
  if (seen.everyone + bytes.length > STORAGE_ALL) fail(507, 'The forum’s picture space is full. Tell an admin.');

  const id = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await DB.batch([
    DB.prepare('INSERT INTO images (id, user_id, type, bytes, width, height, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
      .bind(id, user.id, info.type, bytes.length, info.width, info.height, c.now),
    DB.prepare("INSERT INTO hits (kind, key, at) VALUES ('image', ?1, ?2)").bind(String(user.id), c.now),
  ]);
  try {
    await c.env.IMAGES.put(key(id), bytes, { httpMetadata: { contentType: info.type } });
  } catch (err) {
    await DB.prepare('DELETE FROM images WHERE id = ?1').bind(id).run();
    throw err;
  }
  return { status: 201, body: { image: { id, type: info.type, width: info.width, height: info.height, bytes: bytes.length } } };
}

// GET /images/ID. A picture never changes once uploaded, so browsers may keep it.
export async function serve(c) {
  const obj = await c.env.IMAGES.get(key(c.params[0]));
  if (!obj) {
    return new Response('Not found.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType || 'application/octet-stream',
      'Content-Length': String(obj.size),
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: obj.httpEtag,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  });
}
