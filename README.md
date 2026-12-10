# Hitclub Records — site

The label's home page for hitclubrecords.com: a static one-page site (HTML, CSS and a
little JavaScript, no build step), in a dark mid-2000s "profile" look.

The album has its own site in the `Hitclub Site` folder next to this one
(howthehitclubstolechristmas.com). This site links to it for listening and the full
tracklist, and uses the same EmailOctopus sign-up form, so both fill one mailing list.

## Files

- `index.html` — the page. News, the roster and the label details are written straight into it.
- `styles.css` — the look. Colours are at the top.
- `script.js` — the player and its tracklist (`TRACKS`), the release countdown, the Share
  button and the mailing-list form.
- `guestbook.js` — the guestbook (see below), and the comment walls on the artist pages.
- `artists/` — one page per artist (see "Artist pages" below): `artists.js` holds every
  artist's details, `artist.js` builds the pages from it, and each artist has a folder
  (`artists/healer/` and so on) with a small `index.html`.
- `forum/` — the forum's page (`index.html`, `forum.js`, `forum.css`, `bbcode.js` for post formatting).
- `forum-api/` — the forum's back end, a Cloudflare Worker (see its own README).
- `CNAME` — tells GitHub Pages the site's domain. Don't delete it.
- `assets/` — logo, cover, icons, `og.png` (the picture shown in link previews).
  `assets/source/logo-source.png` is the original logo file.

## Look at it on this computer

```
python -m http.server 8095
```

then open http://localhost:8095. (Opening `index.html` straight from the folder mostly
works too, but the mailing-list form needs a real address.) On localhost the guestbook
talks to a local copy of the comments API (port 8787): see "Running it on your computer"
in the album site's README.

## Everyday changes

- **News:** in `index.html`, copy an `<article class="news">` block to the top of the
  News section and change the title, date and text.
- **"Last updated":** the date under the label name in `index.html`.
- **Artist details and photos:** fill in that artist's entry in `artists/artists.js`
  (see "Artist pages" below).
- **Audio:** put each track's address in `src` in `TRACKS` in `script.js`. Until then
  the play button says "No preview yet".
- **After December 18:** the countdown hides itself and the release line says "Out now".

## Artist pages

Every name on the roster links to that artist's page, e.g.
https://hitclubrecords.com/artists/healer/. Everything on the pages comes from
`artists/artists.js`, one entry per artist: photo, location, genre, members, when they
joined, a bio, links (Bandcamp, Spotify, Apple Music, SoundCloud, YouTube, Instagram,
TikTok, website) and their releases. Anything left as `''` stays off the page, so fill
things in as artists send them. The notes at the top of `artists.js` say what goes where.

- **Photos:** square, 600×600, saved as `assets/artists/SLUG.webp` (SLUG is the folder
  name, e.g. `a-clean-break`); put the file name in `photo`. It shows on the artist's page
  and in the roster on the home page.
- **Bio:** a blank line starts a new paragraph.
- **Comments:** each page has a comment wall that works like the guestbook (a name and a
  message, newest first). It's stored by the same comments API on a board called
  `artist-SLUG`. Delete comments the same way as guestbook entries: add `#admin` to the
  artist page's address.
- **A new artist:** copy one of the folders in `artists/` to a new SLUG and change the
  name and slug in its `index.html`; add an entry to `artists/artists.js`; add a roster
  `<li>` to `index.html`; and add the SLUG to `ARTIST_SLUGS` in the comments API
  (album repo, `comments-api/src/index.js`) and deploy it, or the comment wall won't load.
- **The top menu** is written into each artist page's `index.html` too, so a change to the
  menu on the home page needs the same change in the 14 artist pages.

## Guestbook

People sign with a name (40 characters max) and a message (1000 max); entries show
newest first, 30 at a time. They're stored by the same small API as the album site's
comments (the Cloudflare Worker in the album site's `comments-api/`), on a board of their
own called `guestbook`, so they never mix with the album comments. The API's address is
`data-api` on `<section id="guestbook">` in `index.html`.

The spam limits are the album's: no links, one post per visitor every 15 seconds and 20 an
hour (counting both sites together), no posting the same message twice, a hidden trap
field for bots, and the optional Turnstile bot check.

**Deleting entries:** open https://hitclubrecords.com/#admin, enter the admin key (the
same one as the album comments) and press Unlock. Every entry gets a Delete link. The
browser remembers the key until you press Lock.

**Closing the guestbook:** `READ_ONLY` in the API's `wrangler.jsonc` closes the album
comments and the guestbook together.

## Forum

https://hitclubrecords.com/forum/ is an old-school forum: accounts (username and password, with
an optional email for password resets), sections grouped by category, threads with coloured
tags, replies with BBCode formatting and quotes, picture uploads in posts and profiles, and
moderator tools (delete, sticky, lock, move, ban, clean out spammers). The page is plain files
in `forum/`; everything it shows comes from the forum API in `forum-api/` (a Cloudflare Worker
with its own D1 database, separate from the guestbook's). The API's address is `data-api` on
`<main id="forum">` in `forum/index.html`.

Moderating happens on the forum itself: log in with a moderator or admin account and the
tools show up on threads, posts and profiles. Forgotten passwords: an admin opens the
person's profile and presses Reset password. Sections, tags and making the first admin:
see `forum-api/README.md`.

## Hosting

GitHub Pages, from the `main` branch of
[break99999/hitclub-records](https://github.com/break99999/hitclub-records), at
https://hitclubrecords.com. Pushing to `main` puts changes online within a minute or two.

The domain is at Squarespace Domains. Its DNS has GitHub's four A and four AAAA
records on `@` and a `www` CNAME to `break99999.github.io`, next to the Proton Mail
records (MX, SPF, DKIM, DMARC, verification) that make HQ@hitclubrecords.com work.
Leave those mail records alone when changing anything else.
