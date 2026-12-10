/**
 * Hitclub forum API: a Cloudflare Worker with a D1 (SQLite) database.
 * The pages are in ../forum/ on hitclubrecords.com; see README.md for the whole picture.
 *
 * Reading (anyone)
 *   GET    /forum                       sections by category, tags, totals
 *   GET    /sections/SLUG?page=&tag=    one section's threads, 25 a page (pinned first)
 *   GET    /threads/ID?page=N|last      one thread's posts, 20 a page
 *   GET    /posts/ID/where              { thread_id, page } for a link to one post
 *   GET    /users/NAME                  a profile and its latest posts
 *   GET    /avatars/ID/VERSION          an uploaded profile picture
 *   GET    /images/ID                   a picture uploaded into a post
 *
 * Accounts
 *   POST   /register                    { username, password, email?, website, turnstile? } -> { token, me }
 *   POST   /login                       { username, password }                      -> { token, me }
 *   POST   /logout                      ends this log-in
 *   GET    /me                          { me } (null if the token is no good)
 *   PATCH  /me                          { title?, avatar_url?, bio? }
 *   POST   /me/password                 { current, password }
 *   POST   /me/logout-all               ends every log-in of this account
 *   POST   /me/avatar                   body: the picture itself (JPEG or WebP, 100 KB, 512 × 512 at most)
 *   DELETE /me/avatar                   removes your picture, uploaded or linked
 *
 * Email (only once Resend is set up: config.email)
 *   POST   /me/email                    { email, password }: emails a link that confirms it
 *   POST   /me/email/resend             sends that link again
 *   DELETE /me/email                    takes your email off
 *   POST   /email/confirm               { token } from the link -> { email, username }
 *   POST   /password/forgot             { name (username or email), turnstile? } -> { ok } either way
 *   POST   /password/reset              { token, password } -> { token, me }
 *
 * Posting (logged in, not banned)
 *   POST   /threads                     { section, title, blurb?, tag?, body } -> { thread_id, post_id }
 *   POST   /threads/ID/posts            { body } -> { thread_id, post_id, page }
 *   PATCH  /threads/ID                  { title?, blurb?, tag? } (+ staff: pinned?, locked?, section?)
 *   DELETE /threads/ID                  staff, or its starter while it has no replies
 *   PATCH  /posts/ID                    { body }: your own posts, or staff
 *   DELETE /posts/ID                    your own replies, or staff
 *   POST   /images                      body: the picture itself (JPEG, WebP or GIF, 4 MB and 2048 × 2048 at most)
 *                                       -> { image: { id, … } }; a post shows it as [attach]ID[/attach]
 *
 * Staff
 *   POST   /users/ID/ban                { days? (none: for good), reason? }
 *   POST   /users/ID/unban
 *   POST   /users/ID/purge              deletes all their threads, posts and pictures (spam clean-up)
 *   DELETE /users/ID/avatar             removes their picture
 *   PATCH  /users/ID                    admins: { role?, artist? }
 *   POST   /users/ID/password           admins: sets a temporary password -> { password }
 *
 * Logging in gives the page a random token; it sends it back as
 * "Authorization: Bearer TOKEN". Only the token's SHA-256 is stored.
 */

import { DAY, HttpError, json, corsHeaders, originAllowed, turnstileOn } from './lib.js';
import * as accounts from './accounts.js';
import * as board from './board.js';
import * as images from './images.js';
import * as email from './email.js';

const ROUTES = [
  ['GET', /^\/forum$/, board.index],
  ['GET', /^\/sections\/([a-z0-9-]{1,40})$/, board.section],
  ['GET', /^\/threads\/(\d{1,12})$/, board.thread],
  ['GET', /^\/posts\/(\d{1,12})\/where$/, board.wherePost],
  ['GET', /^\/users\/([^/]{1,120})$/, accounts.profile],
  ['GET', /^\/avatars\/(\d{1,12})\/([a-z0-9]{1,16})$/, accounts.serveAvatar],
  ['GET', /^\/images\/([a-f0-9]{16})$/, images.serve],
  ['POST', /^\/images$/, images.upload],
  ['POST', /^\/register$/, accounts.register],
  ['POST', /^\/login$/, accounts.login],
  ['POST', /^\/logout$/, accounts.logout],
  ['GET', /^\/me$/, accounts.getMe],
  ['PATCH', /^\/me$/, accounts.editMe],
  ['POST', /^\/me\/password$/, accounts.changePassword],
  ['POST', /^\/me\/logout-all$/, accounts.logoutAll],
  ['POST', /^\/me\/avatar$/, accounts.uploadAvatar],
  ['DELETE', /^\/me\/avatar$/, accounts.removeAvatar],
  ['POST', /^\/me\/email$/, email.setEmail],
  ['POST', /^\/me\/email\/resend$/, email.resendConfirm],
  ['DELETE', /^\/me\/email$/, email.removeEmail],
  ['POST', /^\/email\/confirm$/, email.confirmEmail],
  ['POST', /^\/password\/forgot$/, email.forgotPassword],
  ['POST', /^\/password\/reset$/, email.resetWithLink],
  ['POST', /^\/threads$/, board.createThread],
  ['POST', /^\/threads\/(\d{1,12})\/posts$/, board.reply],
  ['PATCH', /^\/threads\/(\d{1,12})$/, board.editThread],
  ['DELETE', /^\/threads\/(\d{1,12})$/, board.deleteThread],
  ['PATCH', /^\/posts\/(\d{1,12})$/, board.editPost],
  ['DELETE', /^\/posts\/(\d{1,12})$/, board.deletePost],
  ['POST', /^\/users\/(\d{1,12})\/ban$/, accounts.ban],
  ['POST', /^\/users\/(\d{1,12})\/unban$/, accounts.unban],
  ['POST', /^\/users\/(\d{1,12})\/purge$/, accounts.purge],
  ['DELETE', /^\/users\/(\d{1,12})\/avatar$/, accounts.clearAvatar],
  ['PATCH', /^\/users\/(\d{1,12})$/, accounts.editUser],
  ['POST', /^\/users\/(\d{1,12})\/password$/, accounts.resetPassword],
];

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(env, request.headers.get('Origin'));
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let res;
    try {
      res = await handle(request, env, ctx);
    } catch (err) {
      if (err instanceof HttpError) {
        res = json({ error: err.message, ...(err.code ? { code: err.code } : {}) }, err.status, err.headers || {});
      } else {
        console.error(err);
        res = json({ error: 'Something broke. Try again.' }, 500);
      }
    }
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    return res;
  },

  // Daily clean-up (see "triggers" in wrangler.jsonc): old rate-limit rows, expired log-ins and
  // email links, and uploaded pictures no post uses.
  async scheduled(event, env, ctx) {
    const now = Date.now();
    ctx.waitUntil(Promise.all([
      env.DB.batch([
        env.DB.prepare('DELETE FROM hits WHERE at < ?1').bind(now - DAY),
        env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?1').bind(now),
        env.DB.prepare('DELETE FROM email_links WHERE expires_at < ?1').bind(now),
      ]),
      images.cleanUp(env, now),
    ]));
  },
};

async function handle(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method;

  if (path === '/') return json({ ok: true, service: 'hitclub-forum' });

  // Changes only from the forum's own pages (browsers always send Origin on these).
  if (method !== 'GET' && !originAllowed(env, request.headers.get('Origin'))) {
    return json({ error: 'Not allowed.' }, 403);
  }

  for (const [m, re, handler] of ROUTES) {
    if (m !== method) continue;
    const match = path.match(re);
    if (!match) continue;
    const c = { request, env, ctx, url, params: match.slice(1), now: Date.now(), user: null };
    c.user = await accounts.sessionUser(c);
    const out = await handler(c);
    if (out instanceof Response) return out;
    const { status, body } = out && out.status && out.body ? out : { status: 200, body: out };
    // Every answer says who's logged in (null if the token is no good) and how the forum is set up.
    return json({
      ...body,
      me: body.me !== undefined ? body.me : accounts.selfUser(c.user, c.now),
      config: {
        read_only: env.READ_ONLY === 'true',
        turnstile: turnstileOn(env) ? env.TURNSTILE_SITE_KEY : null,
        email: email.mailOn(env),
      },
    }, status);
  }
  return json({ error: 'Not found.' }, 404);
}
