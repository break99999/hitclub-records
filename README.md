# Hitclub Records — site

The label's home page for hitclubrecords.com: a static one-page site (HTML, CSS and a
little JavaScript, no build step), in a dark mid-2000s "profile" look.

The album has its own site in the `Hitclub Site` folder next to this one
(howthehitclubstolechristmas.com). This site links to it for listening and the full
tracklist, and uses the same EmailOctopus sign-up form, so both fill one mailing list.

## Files

- `index.html` — the page. News, the roster and the label details are written straight into it.
- `styles.css` — the look. Colours are at the top.
- `script.js` — the player and its tracklist (`TRACKS`), the release countdown, the Merch and
  Forum boxes, the Share button and the mailing-list form.
- `guestbook.js` — the guestbook (see below), and the comment walls on the artist pages.
- `artists/` — one page per artist (see "Artist pages" below): `artists.js` holds every
  artist's details, `artist.js` builds the pages from it, and each artist has a folder
  (`artists/healer/` and so on) with a small `index.html`.
- `merch/` — the merch page and cart (see "Merch" below): `items.json` holds the items,
  prices and shipping, `shop.js` builds the page and runs the cart, `cart.js` keeps the cart
  in the browser (after changing either script, raise the `?v=` number where the pages load
  them, or browsers may run an old copy with the new page), and `thanks/` is the page
  Stripe sends people to after they've paid.
- `shop-api/` — the shop's back end, a Cloudflare Worker that turns a cart into a Stripe
  checkout page.
- `shipping/` — Shipping & returns; `privacy/` — the privacy policy. Both are linked from
  every page's footer (see "Policy pages" under "Merch" below).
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
- **Audio:** each track's `src` in `TRACKS` in `script.js` is its 15-second preview,
  served from the album site's `audio/` folder. A track left at `''` says "No preview yet".
- **After December 18:** at midnight EST (`RELEASE` in `script.js`, the same moment for every visitor) the countdown hides itself, the release line says "Out now", the "is out" news post appears and "Last updated" turns to 12.18.2026 (the after-release text is in `index.html` as `data-after="…"`; `data-after-only` elements stay hidden until then). Add `?outnow` to the address to see that early.

## Artist pages

The Artists button in the top bar opens `artists/` (`artists/index.html`), a list of every
artist with their photo and location. `artist.js` builds it from `artists.js`, in the
same order, so a new artist shows up there as soon as they're added.

Every name on the roster links to that artist's page, e.g.
https://hitclubrecords.com/artists/healer/. Everything on the pages comes from
`artists/artists.js`, one entry per artist: photo, location, members, when they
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
- **The top menu** is written into each page's `index.html`, so a change to the menu on the
  home page needs the same change in the 17 artist pages, `forum/index.html`,
  `merch/index.html` and `merch/thanks/index.html`.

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

## Merch

https://hitclubrecords.com/merch/ lists everything in `merch/items.json`, one card per item.
People add things to a cart (kept in their own browser), pick the country it's going to, and
press **Check out**. The shop API (`shop-api/`, a small Cloudflare Worker) checks the cart
against `items.json`, works out the shipping for that country, and sends them to Stripe's
checkout page with everything filled in: the items and sizes, the shipping charge, and the
address limited to that country. They pay there (card, Apple Pay, Google Pay) and land on
`merch/thanks/`, which empties their cart. Neither the site nor the API ever sees card
details. Stripe's card fee (2.9% + 30¢ in the US) is the only cost.

Two kinds of items, sent out differently:

- **Things we ship ourselves** (`"from": "us"`: CDs, anything we have boxes of): pack it and
  mail it to the address on the Stripe payment. There are two of us mailing CDs, one in the
  US and one in Canada; each shipping region says which one sends its orders (`mailFrom`,
  below), and so does each order (see "Orders").
- **Print-on-demand** (`"from": "pod"`: shirts, hoodies): order it from Printful (or
  Printify) for that customer, and they print it and ship it straight to them (see
  "Printful drafts" below).

The home page has a Merch box too: `script.js` lists the same items from `items.json` (drafts
left out), each linking to its card on the merch page, so there is nothing to change there
by hand.

### The items (`merch/items.json`)

One entry per item in `items`, in the order they show:

| Field | What it is |
|---|---|
| `id` | short name, lowercase with hyphens (`"logo-tee"`). The item's address is hitclubrecords.com/merch/#ID. Don't change it while it's in people's carts. |
| `name` | what it's called on the page, on Stripe and on the receipt |
| `kind` | the small label above it: `"CD"`, `"T-shirt"`, `"Hoodie"` … |
| `price` | in dollars, as a number: `12` or `12.50`. `0` shows "Coming soon". |
| `photos` | file names in `assets/merch/`, square JPGs (800×800 is plenty). The first is the big one and the one Stripe shows. |
| `about` | a line or two. `\n\n` starts a new paragraph. |
| `sizes` | e.g. `["S", "M", "L", "XL"]`; people pick one before adding it. `[]` for things without sizes. |
| `sizeChart` | optional, for things with sizes: a "Size chart" link next to the size menu opens a small table (inches, with a switch to cm). `rows` is a list of `{ "name": "Width", "in": { "S": 19.75, … } }`, the measurement in inches for each size (`[34, 37]` for a range like "Fits chest"); `note` is a line under it. Take the numbers from the blank's size guide in Printful. |
| `ships` | shown as "Shipping: …" on the card, e.g. `"Made to order: ships in 5–10 days"` |
| `preorder` | `true` puts a red "Preorder" tag on its card, on its line in the cart and in the home page's Merch box. Say when it ships in `ships`. Take it out once it's in stock. |
| `from` | `"us"` or `"pod"`: who sends it out, which decides its shipping (below). `"us"` things go out from the US or from Canada depending on where they're going. |
| `printful` | for `"pod"` things: Printful's variant ID for each size, e.g. `{ "S": 123, "M": 124 }` (just the number if there are no sizes). See "Printful drafts". |
| `soldOut` | `true` greys out the button and takes it out of carts |
| `draft` | `true` keeps it off the live page: it shows only on this computer, or with `?drafts` on the end of the address (https://hitclubrecords.com/merch/?drafts), and can't be bought on the live site. Take it out when the item is ready. |

It's JSON, so: double quotes, a comma between entries, no comma after the last one. If the
merch page says "Couldn't load the merch", a comma or quote is off.

Prices and shipping always come from this file: the API reads it from the live site, so a
change needs only a push. Allow a few minutes after pushing (GitHub Pages and the API each
keep a copy for a little while).

### Shipping (`shipping` in `merch/items.json`)

One entry per region:

```json
{
  "name": "the UK",
  "countries": ["GB"],
  "mailFrom": "CA",
  "rates": {
    "us": { "first": 9.5, "extra": 7.5 },
    "pod": { "first": 5, "extra": 1.5 }
  }
}
```

- `name` is how it reads on Stripe: "Shipping to the UK".
- `label` (optional) is the region's row on the Shipping & returns page when `name` wouldn't
  read well there (two regions are named "your country" for Stripe).
- `mailFrom`: where our own things (`"from": "us"`) going to this region are mailed from,
  `"CA"` (Canada) or `"US"`. Leave it out for the US. Set the `"us"` rates to what that
  mailer's post office charges. A region mailed from Canada may only list countries Canada
  Post sends Small Packets to (see below).
- `countries` are two-letter country codes (`"CA"` Canada, `"GB"` UK, `"DE"` Germany …). Only
  these show in the cart's "Ship to" list; a country in no region can't be picked.
- `rates`: things from the same place go in one package. The first thing costs `first`, each
  one after it `extra`. A cart with 3 CDs and 1 shirt to the US: CDs 6 + 1 + 1, shirt 6 = $14.
- Leave out `"pod"` (or `"us"`) in a region and those items can't be shipped there: the cart
  says so and won't check out.
- To stop shipping somewhere, delete its code; to add one, put its code in a region. A
  country can only be in one region. `npm test` in `shop-api/` checks every code is one
  Stripe accepts.

The regions now (December 2026), and where the numbers come from:

| Region | CDs mailed from | CD first / extra | Shirt first / extra |
|---|---|---|---|
| the US | US | $6 / $1 | $6 / $2.50 |
| Puerto Rico and Guam | US | $6 / $1 | $12.50 / $6 |
| Canada | Canada | $6 / $1 | $9 / $2 |
| the UK | Canada | $9.50 / $7.50 | $5 / $1.50 |
| the EU (27 countries) | Canada | $11.50 / $9 | $5 / $1.50 |
| Australia and New Zealand | Canada | $10.50 / $8.50 | $8 / $1.50 |
| Libya, Palestine, Somalia, Pitcairn, Tokelau, Tuvalu, Wallis and Futuna ("your country") | US | $28 / $14 | $12.50 / $6 |
| everywhere else ("your country") | Canada | $11.50 / $8.50 | $12.50 / $6 |

- **CDs within the US** (and Puerto Rico, Guam): USPS Ground Advantage or Media Mail.
- **CDs within Canada** go untracked as Canada Post oversized Lettermail, about C$4.29 for
  one CD in a mailer (up to 200 g) and C$5.98 for two (up to 300 g), from postalcalculator.com
  in December 2026 (Canada Post's parcel price list doesn't cover Lettermail); it has to be under 2 cm
  thick and 500 g, so 4 or more CDs go as a Regular Parcel (about C$11–19 by distance) and
  cost a little more than they bring in. Same $6 / $1 as in the US.
- **CDs from Canada to other countries** go by Canada Post **Small Packet International –
  Air**: untracked, but about half what USPS charges for its cheapest tracked international
  service. Prices from Canada Post's Consumer Prices (effective September 7, 2026; the
  Small Packet table dates from July 2, 2025): `first` is the highest price in the region
  for up to 250 g (one CD in a mailer) and `first` + `extra` covers up to 500 g (two or
  three CDs), changed to US dollars at C$1.40 per US$1 (the rate was about C$1.43 in
  mid-December 2026, which leaves a little room if the Canadian dollar gets stronger) and
  rounded up to the next 50¢. For 250 g Canada Post charges from C$12.81 to C$16.00
  depending on the country, so nobody pays much more than it costs. If it gets much
  stronger (below about C$1.35 per US$1), raise these.
- **CDs from the US abroad** (only the seven places in their own region now) go by USPS
  **First-Class Package International Service**: the post-office price (USPS Notice 123,
  October 2026) for up to 8 oz, and `extra` covers going up to 16 oz.
- **Why those seven go from the US:** Canada Post has suspended mail to Libya, Somalia and
  the West Bank and Gaza (its service alerts, November 4, 2026), and it doesn't send Small
  Packets to Pitcairn, Tokelau, Tuvalu or Wallis and Futuna (letters only). Its suspension
  list changes; check https://www.canadapost-postescanada.ca/cpc/en/our-company/news-and-media/service-alerts.page
  and move a country to the US-mailed region if Canada Post stops serving it.
- **Shirts:** Printful's own rates for t-shirts (printful.com/shipping), rounded up. The US
  rate also covers Printful's $0.40 holiday surcharge.
- Left out on purpose: countries USPS had stopped mailing to when the shop opened
  (Afghanistan, Bermuda, Bhutan, Haiti, Kiribati, Seychelles, South Sudan, Sudan,
  Turkmenistan, Yemen; see about.usps.com, International Service Alerts), Russia and
  Belarus (Printful doesn't ship there), and Antarctica and uninhabited islands. If an order
  comes in for somewhere the post or Printful turns out not to reach, refund it in Stripe
  and take the country out.
- Buyers abroad may be charged import tax or a handling fee by their country on delivery
  (the merch page says so). Printful may also add VAT or GST to its own bill for shirts sent
  to some countries, which comes out of what you make on them.

### Policy pages (`shipping/`, `privacy/`)

- **Shipping & returns** (`shipping/`): its rates table is filled in from `merch/items.json`, so
  it always matches the cart (the region named "your country" shows as "Everywhere else").
  Everything else on it is written by hand: the shipping times, the 30-day promise for
  damaged, wrong or lost orders, no returns for a wrong size or a change of mind, and that we
  email tracking. Keep it true; if you do things differently, change the page.
- **Privacy policy** (`privacy/`): says what each part of the site collects (orders, the
  newsletter, the guestbook and comment walls, the forum, visit counts, email) and who else
  handles it. When something new collects information (a new form, a new service), add it
  there and change the date at the top.
- In Stripe, **Settings → Public details**, put https://hitclubrecords.com/privacy/ as the
  privacy policy and https://hitclubrecords.com/shipping/ as the refund/terms page, so they
  show on Stripe's checkout page and receipts too.

### Orders

Each order shows up in the Stripe dashboard under **Payments**: the items with their sizes, the
shipping address, and in the payment's details these notes: **mail_from_usa** or
**mail_from_canada** (what to mail, and which of us mails it; orders from before
December 16, 2026 say **ship_ourselves** instead) and **print_on_demand** (what to order from
Printful). The payment's description lists everything too, and begins "Hitclub merch (mail
from Canada)" or "Hitclub merch (mail from the US)" when there's a CD in it, so the payments
list shows where each order goes without opening it.

### Setting up Stripe (once)

1. Make an account at stripe.com and fill in the business and bank details it asks for
   (payouts go to that bank account).
2. **Settings → Business → Public details:** business name Hitclub Records, support email
   HQ@hitclubrecords.com, website https://hitclubrecords.com, and a support address that
   isn't anyone's home (it's printed on receipts). The statement descriptor (what shows on
   people's card statements) can be HITCLUB RECORDS.
3. **Settings → Customer emails:** turn on emails for **successful payments**, so buyers
   get a receipt (the thanks page tells them one is coming).
4. Under your own profile's **communication preferences**, turn on the email for
   successful payments, so you hear about each order.
5. **Settings → Branding:** the logo and colours on Stripe's checkout page.
6. Sales tax: Stripe Tax can work it out at checkout for an extra fee per sale
   (`STRIPE_TAX` in `shop-api/wrangler.jsonc`). Whether you need to collect it depends on
   where you are and where you sell; check before turning it on.

Payment links and Stripe products aren't needed: the API describes each order to Stripe itself.

### The shop API (`shop-api/`)

It needs one secret: a Stripe API key, from **Developers → API keys** in the Stripe dashboard.
A **restricted key** with only **Checkout Sessions: Write** is safest; if checkout then fails,
`npx wrangler tail` in `shop-api/` shows Stripe's message, which names any other permission it
needs. Nobody else should see the key: you type it in yourself, below.

**On this computer** (test mode, nothing real is charged):

1. In `shop-api/`: `npm install`, then copy `.dev.vars.example` to `.dev.vars` and put a
   **test** key (`sk_test_…` or `rk_test_…`) after `STRIPE_SECRET_KEY=`.
2. `npm run dev` (the API, on port 8790) and, in the site folder, `python -m http.server 8095`.
3. Open http://localhost:8095/merch/ (drafts show here, and the page uses the local API). Pay
   with Stripe's test card 4242 4242 4242 4242, any future date, any CVC.

`npm test` in `shop-api/` checks the prices, shipping and checkout without any Stripe key
(stand-ins play Stripe and Printful).

**Going live:** in `shop-api/`, run `npx wrangler secret put STRIPE_SECRET_KEY` and paste the
**live** key, then `npx wrangler deploy`. The API is at
https://hitclub-shop.hitclub-comments.workers.dev (`data-api` on `#shop` in
`merch/index.html`). Then push the site.

### Printful drafts

When someone pays for a shirt, Stripe tells the shop API (`/stripe-webhook`), which makes a
**draft** order in Printful with the shirts, sizes and address. It never confirms one, and
Printful only charges for confirmed orders. CDs are left out. So for each shirt order: open
the draft in Printful, check it, and confirm it.

**If a paid shirt order has no draft** after a few minutes, look at the webhook in Stripe:
the failed delivery says why. Stripe keeps retrying for up to three days, so fixing the cause
is enough. Or order it by hand (below), and delete the draft if one turns up later.
Expect to do these by hand: Brazil (Printful needs the buyer's tax number),
possibly Japan (Printful uses its own prefecture codes), and Ascension, Åland, Saint
Barthélemy, Caribbean Netherlands and Tristan da Cunha, which aren't on Printful's country
list. Refunding in Stripe doesn't cancel anything in Printful: delete the draft yourself.

Setting it up (once):

1. In Printful, add each shirt as a **product in the store** (the Manual order / API one), in
   every size sold. A product template alone isn't enough. If the store has a setting that
   confirms orders automatically, keep it off.
2. At developers.printful.com/tokens, make a private token for that one store that can read
   products and view and manage orders. It has an end date: note it, because drafts stop when
   it runs out.
3. Put it after `PRINTFUL_TOKEN=` in `shop-api/.dev.vars`, run `npm run printful-variants` in
   `shop-api/`, and copy each size's ID into the item's `printful` in `merch/items.json`.
   Push the site.
4. In `shop-api/`: `npx wrangler secret put PRINTFUL_TOKEN`, then `npx wrangler deploy`.
5. In Stripe (live mode), add a webhook for
   `https://hitclub-shop.hitclub-comments.workers.dev/stripe-webhook` with the events
   `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Copy its
   signing secret (`whsec_…`) into `npx wrangler secret put STRIPE_WEBHOOK_SECRET`.

### Sending out a shirt by hand (Printful)

Once, in Printful: add a store of the kind **Manual order platform / API**, then make each
shirt as a **product template** (pick the blank, upload the art, save the mockups for the
merch page). Printify works the same way: **My Products → Create order → Manual**.

For each paid order: in Printful, **Orders → New order**, pick that store, add the product in
the size from the Stripe payment, paste in the customer's name and shipping address, choose
shipping and pay for it. Printful emails tracking when it ships.

Set `price` so it covers Printful's price for the shirt plus Stripe's fee, and the `"pod"`
shipping rates so they cover what Printful charges for shipping.

### Shipping CDs ourselves

Send each order with a CD to whoever its note names: **mail_from_usa** to the US mailer,
**mail_from_canada** to the Canada mailer, with the name, address and what's in it.

**From the US:** USPS Media Mail is allowed for CDs and is the cheapest way to send them in
the US (it's slow). Pirate Ship (free to use) sells discounted USPS labels you print at home.

**From Canada:** within Canada, a CD in a padded mailer goes as oversized Lettermail with
stamps (no tracking). Abroad, Small Packet International – Air, bought at a post office
counter or on canadapost.ca, which fills in the customs declaration that anything with goods
leaving Canada needs. Small Packet has no tracking, so "when we mail it" is the last news;
the Shipping & returns page promises a new CD or a refund if one never turns up.

## Forum

https://hitclubrecords.com/forum/ is an old-school forum: accounts (username and password, with
an optional email for password resets), sections grouped by category, threads with coloured
tags, replies with BBCode formatting and quotes, picture uploads in posts and profiles, and
moderator tools (delete, sticky, lock, move, ban, clean out spammers). The page is plain files
in `forum/`; everything it shows comes from the forum API in `forum-api/` (a Cloudflare Worker
with its own D1 database, separate from the guestbook's). The API's address is `data-api` on
`<main id="forum">` in `forum/index.html`.

The home page's Forum box shows the newest thread in each section (up to four, newest
first) and the member, thread and post totals, from the same API (`data-api` on
`<section id="forum">` in `index.html`; on localhost it uses the local API on port 8788).
If the API doesn't answer, the box just shows its links.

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
