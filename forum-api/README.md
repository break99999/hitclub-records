# Hitclub forum API

The back end of https://hitclubrecords.com/forum/: a Cloudflare Worker with a D1 (SQLite)
database. The pages themselves are in `../forum/` and are served by GitHub Pages with the
rest of the site. Every route is listed at the top of `src/index.js`.

- `src/index.js` — routes, browser access (CORS), the daily clean-up
- `src/accounts.js` — sign-up, log-in, profiles, bans, roles, password resets
- `src/board.js` — sections, threads, posts, and keeping the counts right
- `src/images.js` — pictures uploaded into posts
- `src/email.js` — email addresses on accounts and resetting a forgotten password by email
- `src/lib.js` — shared helpers (password hashing, text clean-up, spam checks)
- `migrations/` — the database tables, then the first sections and tags
- `tests/` — automated checks of the whole API (`npm test`, see below)

## How accounts work

- A username and a password. Usernames are 3–20 letters, numbers, spaces and `_ . ! -`. An
  email address is optional and only used to reset a forgotten password (see below).
- Passwords are stored as PBKDF2-SHA256 hashes (`PBKDF2_ITERATIONS` in `wrangler.jsonc`), never as text.
- Logging in gives the browser a random token that it keeps in localStorage. Only the token's
  SHA-256 is stored, and log-ins last 60 days. Changing your password logs you out everywhere else.
- Roles: `member`, `mod`, `admin`. Moderators delete posts and threads, sticky, lock, move, ban,
  remove profile pictures and clean out spammers. Admins can also change roles, give the Artist
  badge and reset passwords.

## Profile pictures

People upload one on their account page, or paste an https link instead. The page crops the
picture to a square, shrinks it to 256 × 256 and turns it into WebP (JPEG where the browser
can't make WebP), which also drops hidden data such as where a photo was taken. GIFs stop moving.
The API checks it again from its own bytes (JPEG or WebP, still, 512 × 512 and 100 KB at most,
10 changes an hour) and keeps it in the `avatars` table. It's served at
`/avatars/<user id>/<version>`, and `users.avatar_url` holds that address while someone has one.
Removing a picture, replacing it with a link or "Delete all their posts" deletes the stored file.

## Spam limits

- Sign-up: hidden trap field, 3 accounts per IP address a day, 30 sign-ups an hour site-wide,
  and the Turnstile bot check (see below).
- Log-in: 10 wrong passwords per username and 30 per IP address in 15 minutes, then a wait.
- Posting: one post every 10 seconds, no posting the same thing twice in an hour, 40 posts and
  6 new threads an hour per person (staff aren't capped), and 600 posts an hour site-wide.
- Email: 3 emails an hour per account and 10 per IP address, 10 "Forgot your password?" asks
  an hour per IP address (with the Turnstile check), and 90 emails a day site-wide (Resend's
  free plan sends 100).
- IP addresses are only stored scrambled, in the `hits` table, and erased after a day.

## Running it on your computer

```
npm install
copy .dev.vars.example .dev.vars
npm run db:local
npm run dev
```

The API runs on http://localhost:8788 (with a local stand-in for the R2 bucket, and
http://localhost:8788/__scheduled?cron=23+4+*+*+* runs the daily clean-up). Serve the site
folder (`python -m http.server 8095` in the folder above) and open
http://localhost:8095/forum/: on localhost the page uses the local API. For made-up people and
threads to click around in, run `node tests/seed.mjs` once on the empty database (every demo
password is `demo-password-1`).

To make yourself admin locally, register on the page, then:

```
npx wrangler d1 execute DB --local --command "UPDATE users SET role = 'admin' WHERE username_key = 'your name in lowercase'"
```

## Tests

```
npm test
```

Runs about 200 checks against a throwaway copy of the API in about two minutes: sign-up and
log-in, permissions, posting, moderation, spam limits, profile pictures, pictures in posts,
email and password resets. `tests/run.mjs` starts its own `wrangler dev` on port 8789 with a
fresh database under `.wrangler/test-*` (your `npm run dev` data and the live forum aren't
touched), loads demo people from `tests/seed.mjs`, and catches emails with
`tests/mail-standin.mjs` instead of sending them. Run it before deploying a change; a failed
check prints `FAIL` with what came back. Port 8789, and 8799 for the email stand-in, need to be
free.

## Putting it online (first time)

```
npx wrangler d1 create hitclub-forum
npx wrangler r2 bucket create hitclub-forum-images
```

(R2 has to be turned on once in the Cloudflare dashboard first.) Put the `database_id` it
prints into `wrangler.jsonc`, then:

```
npm run db:remote
npm run deploy
```

The API's address (`https://hitclub-forum.<account>.workers.dev`) must match `data-api` in
`../forum/index.html` and `connect-src` in that page's Content-Security-Policy line.
Then register on the live forum and make yourself admin with the same command as above, but
with `--remote` in place of `--local`.

## Pictures in posts

The editor's Upload image button (or pasting or dropping a picture into the box) uploads it and
puts `[attach]ID[/attach]` in the post. The page shrinks still pictures to 1600 pixels on the
longest side as WebP (JPEG where the browser can't make WebP); GIFs go up as they are, so they
keep moving. The API checks each one from its own bytes: JPEG, WebP or GIF, 4 MB and
2048 × 2048 at most, 30 an hour per person (staff aren't limited), 500 MB per person and 9 GB
for the whole forum (inside R2's free 10 GB).

The files are in the R2 bucket `hitclub-forum-images` as `img/<id>`, served at `/images/<id>`.
The `images` table says who uploaded each one and `post_images` which posts show it (a quote
shows the quoted post's pictures too). A picture no post shows is deleted: straight away when
its post is edited, deleted or goes with its thread, and by the daily clean-up a day after an
upload that never made it into a post. "Delete all their posts" deletes every picture that
person uploaded, even ones others quoted.

## Turnstile bot check on sign-up

It's on when both of these are set, and off when either is missing:

1. In the Cloudflare dashboard, Turnstile → Add widget: hostnames `hitclubrecords.com` and
   `www.hitclubrecords.com`, mode Managed. It gives a site key and a secret key.
2. The secret key, set from this folder (it asks for it; it never goes in a file):
   `npx wrangler secret put TURNSTILE_SECRET`
3. The site key (public) as `TURNSTILE_SITE_KEY` in `wrangler.jsonc`, then `npm run deploy`.

To try it locally, put Cloudflare's test keys in `.dev.vars` (see `.dev.vars.example`) and
restart `npm run dev`.

## Email and password resets

Anyone can put an email address on their account, at sign-up or on the account page (which
asks for their password). It's only kept once they click the link emailed to it, and only they
see it. "Forgot your password?" on the log-in page takes a username or an email and sends a
reset link to the confirmed address; the answer is the same whether or not the account exists
or has an email, so it can't be used to find out who's registered. A confirm link works for 24
hours, a reset link once and for an hour, and only the newest of each works. Resetting logs the
account out everywhere and logs it in on that browser. Links carry a random token after the `#`
(`/forum/?reset#…`), so it never reaches a server log; only its SHA-256 is stored, in
`email_links`. Accounts without an email still go through an admin (Reset password on their
profile).

Emails go out through [Resend](https://resend.com) as `MAIL_FROM` (replies go to
`MAIL_REPLY_TO`), with links to `SITE_URL`. It's on once the `RESEND_API_KEY` secret is set too;
until then the forum shows no email boxes and says to email HQ, as before. To set it up:

1. Sign up at resend.com (the free plan is enough), then Domains → Add domain →
   `hitclubrecords.com`.
2. Resend lists a few DNS records (named `resend._domainkey` and `send`). Add each one in
   Squarespace's DNS settings for the domain, exactly as shown, and wait for Resend to say
   Verified. They don't touch the Proton Mail records. Leave click and open tracking off.
3. API Keys → Create API key, with Sending access for `hitclubrecords.com` only. Then from this
   folder (it asks for the key; it never goes in a file):
   `npx wrangler secret put RESEND_API_KEY`

Locally, email is off unless `.dev.vars` sets `SITE_URL`, `RESEND_API_KEY` and `MAIL_API`: the
address of a stand-in server that accepts Resend's `POST /emails`, so nothing is really sent.

## Everyday changes

Sections and tags live in the database. Change them with `npx wrangler d1 execute DB --remote --command "…"`:

```sql
-- rename or reword a section
UPDATE sections SET name = 'Gigs', description = 'Shows and meetups.' WHERE slug = 'shows';
-- add one (position orders the forum index; staff_only = 1 means only staff start threads)
INSERT INTO sections (slug, category, name, description, position) VALUES ('gear', 'Community', 'Gear', 'Synths, mics, tape machines.', 55);
-- a new tag
INSERT INTO tags (slug, label, color, position) VALUES ('meme', 'Meme', '#8a6d1f', 90);
```

Delete a section only once it has no threads. **Closing the forum:** set `READ_ONLY` to
`"true"` in `wrangler.jsonc` and deploy: everything stays readable, nobody can post or sign up.
