// Lists the products in the Printful store with the variant IDs items.json needs.
// Run with `npm run printful-variants` in shop-api/; reads PRINTFUL_TOKEN from .dev.vars.
// It only reads from Printful.
const token = process.env.PRINTFUL_TOKEN;
if (!token) {
  console.error('Put your Printful token after PRINTFUL_TOKEN= in shop-api/.dev.vars first.');
  process.exit(1);
}

async function get(path) {
  const res = await fetch('https://api.printful.com' + path, { headers: { Authorization: `Bearer ${token}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`Printful said HTTP ${res.status}: ${(data.error && data.error.message) || data.result || ''}`);
    process.exit(1);
  }
  return data;
}

const { result: products, paging } = await get('/store/products?limit=100');
if (!products.length) console.log('No products in this store yet.');
for (const { id } of products) {
  const { result } = await get(`/store/products/${id}`);
  console.log(`\n${result.sync_product.name}`);
  for (const v of result.sync_variants) {
    console.log(`  ${v.id}  ${v.name}${v.synced ? '' : '  (NOT SYNCED: finish setting it up in Printful)'}`);
  }
}
if (paging && paging.total > products.length) console.log(`\n(${paging.total - products.length} more products not shown)`);
