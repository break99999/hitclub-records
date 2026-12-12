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
    photo: '',
    location: '',
    genre: '',
    members: '',
    since: '',
    bio: ``,
    links: { bandcamp: '', spotify: '', apple: '', soundcloud: '', youtube: '', instagram: '', twitter: '', tiktok: '', website: '' },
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
    photo: '',
    location: '',
    genre: '',
    members: '',
    since: '',
    bio: ``,
    links: { bandcamp: '', spotify: '', apple: '', soundcloud: '', youtube: '', instagram: '', twitter: '', tiktok: '', website: '' },
    releases: ['HCR001'],
  },
  {
    slug: 'hermit-of-babylon',
    name: 'Hermit of Babylon',
    photo: '',
    location: '',
    genre: '',
    members: '',
    since: '',
    bio: ``,
    links: { bandcamp: '', spotify: '', apple: '', soundcloud: '', youtube: '', instagram: '', twitter: '', tiktok: '', website: '' },
    releases: ['HCR001'],
  },
  {
    slug: 'cosolus',
    name: 'cosolus',
    photo: '',
    location: '',
    genre: '',
    members: '',
    since: '',
    bio: ``,
    links: { bandcamp: '', spotify: '', apple: '', soundcloud: '', youtube: '', instagram: '', twitter: '', tiktok: '', website: '' },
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
    photo: '',
    location: '',
    genre: '',
    members: '',
    since: '',
    bio: ``,
    links: { bandcamp: '', spotify: '', apple: '', soundcloud: '', youtube: '', instagram: '', twitter: '', tiktok: '', website: '' },
    releases: ['HCR001'],
  },
  {
    slug: 'sovlbird',
    name: 'SOVLBIRD',
    photo: '',
    location: '',
    genre: '',
    members: '',
    since: '',
    bio: ``,
    links: { bandcamp: '', spotify: '', apple: '', soundcloud: '', youtube: '', instagram: '', twitter: '', tiktok: '', website: '' },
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
    photo: '',
    location: '',
    genre: '',
    members: '',
    since: '',
    bio: ``,
    links: { bandcamp: '', spotify: '', apple: '', soundcloud: '', youtube: '', instagram: '', twitter: '', tiktok: '', website: '' },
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
    photo: '',
    location: '',
    genre: '',
    members: '',
    since: '',
    bio: ``,
    links: { bandcamp: '', spotify: '', apple: '', soundcloud: '', youtube: '', instagram: '', twitter: '', tiktok: '', website: '' },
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
    photo: '',
    location: '',
    genre: '',
    members: '',
    since: '',
    bio: ``,
    links: { bandcamp: '', spotify: '', apple: '', soundcloud: '', youtube: '', instagram: '', twitter: '', tiktok: '', website: '' },
    releases: ['HCR001'],
  },
];
