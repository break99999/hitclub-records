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
- `CNAME` — tells GitHub Pages the site's domain. Don't delete it.
- `assets/` — logo, cover, icons, `og.png` (the picture shown in link previews).
  `assets/source/logo-source.png` is the original logo file.

## Look at it on this computer

```
python -m http.server 8095
```

then open http://localhost:8095. (Opening `index.html` straight from the folder mostly
works too, but the mailing-list form needs a real address.)

## Everyday changes

- **News:** in `index.html`, copy an `<article class="news">` block to the top of the
  News section and change the title, date and text.
- **"Last updated":** the date under the label name in `index.html`.
- **Artist photos:** square pictures, 200×200, saved as `assets/artists/NAME.webp`.
  In the roster, swap that artist's `<span class="photo" aria-hidden="true"></span>`
  for `<img class="photo" src="assets/artists/NAME.webp" alt="">`.
- **Audio:** put each track's address in `src` in `TRACKS` in `script.js`. Until then
  the play button says "No preview yet".
- **After December 18:** the countdown hides itself and the release line says "Out now".

## Still to do

- **Guestbook:** the section says "Opening soon". It needs the comments API (in the
  album site's `comments-api/`) to keep this site's posts apart from the album's
  comments, and to accept posts from hitclubrecords.com.

## Hosting

GitHub Pages, from the `main` branch of
[break99999/hitclub-records](https://github.com/break99999/hitclub-records), at
https://hitclubrecords.com. Pushing to `main` puts changes online within a minute or two.

The domain is at Squarespace Domains. Its DNS has GitHub's four A and four AAAA
records on `@` and a `www` CNAME to `break99999.github.io`, next to the Proton Mail
records (MX, SPF, DKIM, DMARC, verification) that make HQ@hitclubrecords.com work.
Leave those mail records alone when changing anything else.
