/* Hitclub Records — the roster: one entry per artist, in roster order.
 *
 * Each artist's page (artists/SLUG/) is built from their entry here by
 * artist.js. Anything left as '' stays off the page, so fill things in as
 * the artists send them:
 *
 *   photo     a square picture, 600×600, saved as assets/artists/SLUG.webp;
 *             put its file name here ('healer.webp'). It also shows on the
 *             home page's roster.
 *   location  e.g. 'Brooklyn, NY'
 *   genre     e.g. 'Emo / shoegaze'
 *   members   for bands, e.g. 'Sam (guitar), Alex (drums)'
 *   since     when they joined the label, e.g. '2026'
 *   bio       the About text. A blank line starts a new paragraph.
 *   links     full addresses (https://…). The button labels are in artist.js.
 *   releases  catalog numbers from RELEASES below.
 *
 * Names are spelled and capitalised exactly as the artists want them,
 * the same as TRACKS in script.js. The slug is the page's folder name and
 * its comment wall ("artist-SLUG" in the comments API), so don't change it.
 */
window.RELEASES = {
  HCR001: { title: 'How the Hitclub Stole Christmas', url: 'https://howthehitclubstolechristmas.com/' },
};

window.ARTISTS = [
  {
    slug: 'healer',
    name: 'Healer',
    photo: 'healer.webp',
    location: 'Australia',
    genre: 'Alternative rock / incelcore',
    members: '',
    since: '',
    bio: `Healer is an Australian songwriter and, in the project's own words, a "Christian musical prodigy". The SoundCloud page opens with Jeremiah 29:11, and the music is alternative rock with roots in the incelcore scene.

The newest single is "Mime" (2026). Earlier songs include "Girlfriend", "Embarrassing myself" and "I'm still incelcore", plus a cover of UhOhSlater's "Boyz n the Hood" with fellow Hitclub artist Sincerely Stacy.`,
    links: {
      bandcamp: '',
      spotify: 'https://open.spotify.com/artist/5K79IEr75NmdmNXQfi0nvc',
      apple: '',
      soundcloud: 'https://soundcloud.com/healer777',
      youtube: 'https://www.youtube.com/channel/UC1m-WaX2eGESM4q-4-wiqgw',
      instagram: 'https://www.instagram.com/heal_me_777/',
      twitter: 'https://x.com/Heal_Me_777',
      tiktok: '',
      website: '',
    },
    releases: ['HCR001'],
  },
  {
    slug: 'h4rtbrkr',
    name: 'h4rtbrkr',
    photo: 'h4rtbrkr.webp',
    location: 'Los Angeles, CA',
    genre: 'Emo / pop-punk',
    members: '',
    since: '',
    bio: `h4rtbrkr is a singer-songwriter and producer from Los Angeles who calls himself an "internet rockstar". He makes fast, lo-fi emo and pop-punk with catchy hooks and blunt, confessional lyrics, and he started out at 15, recording in GarageBand on iOS.

His 2021 single "I Hate You" took off on SoundCloud and has since passed 18 million plays on Spotify. He often works with Fried By Fluoride, and his newest album, lovesongs vol.1, came out in November 2026.`,
    links: {
      bandcamp: '',
      spotify: 'https://open.spotify.com/artist/3vGd7nWqei0BrHqdSWLvj5',
      apple: 'https://music.apple.com/us/artist/h4rtbrkr/1572585841',
      soundcloud: 'https://soundcloud.com/h4rtbrkr',
      youtube: '',
      instagram: 'https://www.instagram.com/h4rtbrkr/',
      twitter: 'https://x.com/punishedhart',
      tiktok: '',
      website: '',
    },
    releases: ['HCR001'],
  },
  {
    slug: 'untender',
    name: 'Untender',
    photo: 'untender.webp',
    location: '',
    genre: 'Alternative rock',
    members: '',
    since: '',
    bio: `Untender, formerly known as Chickentender, is the self-described "King of the newgens", making alternative rock with "tender rhymes for untender times".

The album Time's Up came out in 2026, followed by the single "Radium Tea" in October. The best-known song is "Hailey" with fellow Hitclub artist blehh, and Untender also appears on the compilation New World Order, Vol. 2.`,
    links: {
      bandcamp: 'https://untender.bandcamp.com/',
      spotify: 'https://open.spotify.com/artist/173vccLRM1AHbY64DM9hoi',
      apple: 'https://music.apple.com/us/artist/untender/1893126033',
      soundcloud: 'https://soundcloud.com/untender',
      youtube: '',
      instagram: 'https://www.instagram.com/untendermusic/',
      twitter: '',
      tiktok: '',
      website: '',
    },
    releases: ['HCR001'],
  },
  {
    slug: 'hermit-of-babylon',
    name: 'Hermit of Babylon',
    photo: 'hermit-of-babylon.webp',
    location: 'United States',
    genre: 'Incelcore',
    members: '',
    since: '',
    bio: `Hermit of Babylon makes short, raw incelcore songs, most of them over in a minute and a half. The DUNGEONTAPE EP (September 2025) collects five of them, including "snowgirl gf", "i need you" and "iwannabesome1".

On SoundCloud, the song "khhv" has picked up covers from other artists in the scene.`,
    links: {
      bandcamp: '',
      spotify: 'https://open.spotify.com/artist/4595UIw2szNMFEoZqxraJe',
      apple: 'https://music.apple.com/us/artist/hermit-of-babylon/1840751467',
      soundcloud: 'https://soundcloud.com/butthole-brady',
      youtube: '',
      instagram: 'https://www.instagram.com/hermitofbabylon/',
      twitter: 'https://x.com/hermit0fbabylon',
      tiktok: '',
      website: '',
    },
    releases: ['HCR001'],
  },
  {
    slug: 'cosolus',
    name: 'cosolus',
    photo: 'cosolus.webp',
    location: '',
    genre: 'Alternative rock / pop-punk',
    members: '',
    since: '',
    bio: `cosolus makes what the SoundCloud page calls "bad rock music": quick alternative rock and pop-punk songs, most of them about a minute long.

The EP together alone vol.1 came out in 2026, and the newest single is "nvm u suck". cosolus has worked with fellow Hitclub artists h4rtbrkr ("i wish you knew") and GULP! ("iwantu2bemine"), and has covered several h4rtbrkr songs.`,
    links: {
      bandcamp: '',
      spotify: 'https://open.spotify.com/artist/61TgjFfZGrro2nMlRssiyO',
      apple: 'https://music.apple.com/us/artist/cosolus/1858851182',
      soundcloud: 'https://soundcloud.com/cosolus',
      youtube: 'https://www.youtube.com/@cosolus',
      instagram: 'https://www.instagram.com/cosolusmusic/',
      twitter: 'https://x.com/suisolus',
      tiktok: '',
      website: '',
    },
    releases: ['HCR001'],
  },
  {
    slug: 'bleeder',
    name: 'bleeder',
    photo: 'bleeder.webp',
    location: 'New Haven, CT',
    genre: 'Emo / pop-punk',
    members: '',
    since: '',
    bio: `bleeder is an independent musician from Connecticut who makes alternative rock songs entirely in the comfort of his bedroom, specializing in DIY melodic post-hardcore, screamo and pop punk.`,
    links: {
      bandcamp: 'https://bleedermusicct.bandcamp.com/',
      spotify: 'https://open.spotify.com/artist/5IgUhx5HlA7esp1UEcsiU3',
      apple: 'https://music.apple.com/us/artist/bleeder/56597371',
      soundcloud: 'https://soundcloud.com/bleedermusic',
      youtube: '',
      instagram: 'https://www.instagram.com/bleedermusic09/',
      twitter: '',
      tiktok: '',
      website: 'https://bleedermusic09.neocities.org/',
    },
    releases: ['HCR001'],
  },
  {
    slug: 'gulp',
    name: 'GULP!',
    photo: 'gulp.webp',
    location: 'United States',
    genre: 'Alternative rock / incelcore',
    members: '',
    since: '',
    bio: `GULP! is a songwriter born in Yokosuka, Japan, and now based in the United States, making alternative rock out of the incelcore scene.

GULP!'s singles include collaborations with fellow Hitclub artists blehh ("one gulp two gulp red gulp blue gulp"), bleeder ("fell for it", with without a life) and cosolus ("iwantu2bemine"). The newest single is "badabadabadabado" (October 2026).`,
    links: {
      bandcamp: '',
      spotify: 'https://open.spotify.com/artist/4jdQgbN98NfwQTuRJ7pUGX',
      apple: 'https://music.apple.com/us/artist/gulp/1890989163',
      soundcloud: 'https://soundcloud.com/gulpcel',
      youtube: 'https://www.youtube.com/@gulpmusic',
      instagram: 'https://www.instagram.com/yokosukashawties/',
      twitter: 'https://x.com/yokosuka__',
      tiktok: 'https://www.tiktok.com/@yokosukashawties',
      website: '',
    },
    releases: ['HCR001'],
  },
  {
    slug: 'sovlbird',
    name: 'SOVLBIRD',
    photo: 'sovlbird.webp',
    location: 'United States',
    genre: 'Alternative rock',
    members: '',
    since: '',
    bio: `SOVLBIRD makes "rock music by the king of the world". The album SPLITTING THE ATOM came out in 2025, and the newest single, "Ignition", followed in August 2026.

Other songs include "WORLD OF SHIT", "Back to Bed" and "gameboy", along with covers of Crustsox ("Bummer Life") and anhero ("DEJECTED").`,
    links: {
      bandcamp: '',
      spotify: 'https://open.spotify.com/artist/2Qdk5Ga4X6Yoy0ZnHhrXVC',
      apple: 'https://music.apple.com/us/artist/sovlbird/1866829988',
      soundcloud: 'https://soundcloud.com/sovlbird',
      youtube: '',
      instagram: '',
      twitter: '',
      tiktok: '',
      website: '',
    },
    releases: ['HCR001'],
  },
  {
    slug: 'a-clean-break',
    name: 'a clean break',
    photo: 'a-clean-break.webp',
    location: 'Providence, RI',
    genre: 'Emo',
    members: '',
    since: '',
    bio: `break is an incel who makes sad songs.`,
    links: {
      bandcamp: '',
      spotify: 'https://open.spotify.com/artist/6PutTZPxXGzPTpTRQ2vvZh',
      apple: 'https://music.apple.com/us/artist/a-clean-break/1737868916',
      soundcloud: 'https://soundcloud.com/acleanbreak',
      youtube: '',
      instagram: 'https://www.instagram.com/acleanbreak_/',
      twitter: '',
      tiktok: '',
      website: '',
    },
    releases: ['HCR001'],
  },
  {
    slug: 'blehh',
    name: 'blehh',
    photo: 'blehh.webp',
    location: 'United States',
    genre: 'Alternative rock',
    members: '',
    since: '',
    bio: `blehh makes short alternative rock songs, with more than 30,000 monthly listeners on Spotify and over a hundred tracks on SoundCloud. "im yours forever <3", "i wanna date her" and "i'm not the man i want to be" are among the most played.

blehh also turns up on other Hitclub artists' songs: Untender's "Hailey" and GULP!'s "one gulp two gulp red gulp blue gulp".`,
    links: {
      bandcamp: '',
      spotify: 'https://open.spotify.com/artist/7xK2BCzxnfGKyptekfh5yA',
      apple: 'https://music.apple.com/us/artist/blehh/1761071717',
      soundcloud: 'https://soundcloud.com/blehh2',
      youtube: '',
      instagram: '',
      twitter: '',
      tiktok: '',
      website: '',
    },
    releases: ['HCR001'],
  },
  {
    slug: 'mil3karton',
    name: 'mil3karton',
    photo: 'mil3karton.webp',
    location: 'Winnipeg, MB',
    genre: 'Alternative rock / emo / incelcore',
    members: '',
    since: '',
    bio: `mil3karton makes rock (incelcore) songs to the best of his very low ability about his boring, boring life

Right about everything culturally societally, theologically

Big fan of 2000's emo bands that suck or are completely different now`,
    links: {
      bandcamp: '',
      spotify: '',
      apple: '',
      soundcloud: 'https://soundcloud.com/mil3karton',
      youtube: 'https://www.youtube.com/@mil3karton',
      instagram: 'https://www.instagram.com/mil3karton/',
      twitter: 'https://x.com/nonwhitearyan',
      tiktok: '',
      website: '',
    },
    releases: ['HCR001'],
  },
  {
    slug: 'slugcat',
    name: 'Slugcat',
    photo: 'slugcat.webp',
    location: '',
    genre: 'Alternative rock',
    members: '',
    since: '',
    bio: `Slugcat writes alternative rock love songs: "please be my girlfriend", "she doesn't think of me" and "it's starting to hurt now" are among the best known.

The self-titled album slugcat came out in 2025, followed in May 2026 by the single "i want to be in love with you".`,
    links: {
      bandcamp: '',
      spotify: 'https://open.spotify.com/artist/4OblxbJeoOH1ozb8FJQiCE',
      apple: 'https://music.apple.com/us/artist/slugcat/1811031986',
      soundcloud: 'https://soundcloud.com/slugcatmusic',
      youtube: 'https://www.youtube.com/channel/UCvQVEmb0JPyG0Wlr21EID2w',
      instagram: 'https://www.instagram.com/cattslug/',
      twitter: 'https://x.com/slugcattt',
      tiktok: '',
      website: '',
    },
    releases: ['HCR001'],
  },
  {
    slug: 'epic-fail',
    name: 'epic fail',
    photo: 'epic-fail.webp',
    location: 'The Midwest',
    genre: 'Scenecore / post-punk / pop-punk',
    members: '',
    since: '',
    bio: `epic fail is a midwestern producer and songwriter who knows nearly every single thing about the world. he makes gay music for incels and also other people too but not because he wants to or anything...

epic fail makes edm but does not know how to dance.`,
    links: {
      bandcamp: '',
      spotify: 'https://open.spotify.com/artist/1aXUVhUL5Qst4JtEwtR5Cw',
      apple: 'https://music.apple.com/us/artist/epic-fail/1785811713',
      soundcloud: 'https://soundcloud.com/failtrolled',
      youtube: '',
      instagram: 'https://www.instagram.com/kingfreakingfailure/',
      twitter: 'https://x.com/beanspeaker',
      tiktok: '',
      website: '',
    },
    releases: ['HCR001'],
  },
  {
    slug: 'dan-desolate',
    name: 'Dan Desolate',
    photo: 'dan-desolate.webp',
    location: '',
    genre: '',
    members: '',
    since: '',
    bio: `"Im just here," says Dan Desolate's SoundCloud page, which holds a handful of songs and covers, among them "GAMER 4", "lag" and a cover of negative xp.

Dan Desolate's song "Zero Degrees" appeared on the 2025 Christmas compilation november gave me hope, december gave me nothing.`,
    links: {
      bandcamp: '',
      spotify: 'https://open.spotify.com/artist/097ErIpJSVWpA8dowUmmc0',
      apple: 'https://music.apple.com/us/artist/dan-desolate/1889574660',
      soundcloud: 'https://soundcloud.com/notafedorbotipromise',
      youtube: '',
      instagram: '',
      twitter: '',
      tiktok: '',
      website: '',
    },
    releases: ['HCR001'],
  },
  {
    slug: 'sincerely-stacy',
    name: 'Sincerely Stacy',
    photo: 'sincerely-stacy.webp',
    location: 'Iowa',
    genre: 'Incelcore / alt rock / pop-punk',
    members: '',
    since: '',
    bio: `sincerely stacy is an alternative rock project started in 2024. he is known for an abrasive sound and collabs with big names such as retardead`,
    links: {
      bandcamp: '',
      spotify: 'https://open.spotify.com/artist/43ScRLzmFKtXKhJhDOD3QM',
      apple: 'https://music.apple.com/us/artist/sincerely-stacy/1745595797',
      soundcloud: '',
      youtube: '',
      instagram: 'https://www.instagram.com/sincerelystacyyy/',
      twitter: 'https://x.com/SincereStacy',
      tiktok: '',
      website: '',
    },
    releases: [],
  },
];
