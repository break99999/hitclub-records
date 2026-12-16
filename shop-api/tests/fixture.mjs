// A made-up catalog for the tests, shaped like merch/items.json.
export const CATALOG = {
  currency: 'usd',
  items: [
    { id: 'cd', name: 'Test Comp', kind: 'CD', price: 12, photos: ['cd.webp'], sizes: [], from: 'us' },
    { id: 'tee', name: 'Logo tee', kind: 'T-shirt', price: 25, photos: [], sizes: ['S', 'M', 'L'], from: 'pod' },
    { id: 'tape', name: 'Tape', kind: 'Cassette', price: 8.5, photos: [], sizes: [], from: 'us' },
    { id: 'draft', name: 'Secret thing', kind: 'Zine', price: 5, sizes: [], from: 'us', draft: true },
    { id: 'gone', name: 'Old shirt', kind: 'T-shirt', price: 20, sizes: ['M'], from: 'pod', soldOut: true },
    { id: 'soon', name: 'Vinyl', kind: 'LP', price: 0, sizes: [], from: 'us' },
  ],
  shipping: [
    { name: 'the US', countries: ['US'], rates: { us: { first: 6, extra: 1 }, pod: { first: 6, extra: 2.5 } } },
    { name: 'Canada', countries: ['CA'], mailFrom: 'CA', rates: { us: { first: 15, extra: 3 } } },
  ],
};
