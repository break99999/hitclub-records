// Settings the test scripts share. tests/run.mjs sets FORUM_TEST_API and FORUM_TEST_STATE for
// its own throwaway API; without them a script talks to `npm run dev` on port 8788 and its data.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const API_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
export const API = process.env.FORUM_TEST_API || 'http://localhost:8788';
export const ORIGIN = 'http://localhost:8096'; // a page address ALLOWED_ORIGINS lets in
const STATE = process.env.FORUM_TEST_STATE;      // the local database folder, if not the usual one

// wrangler, run in forum-api/ against the same local database as the API under test.
export function wrangler(args, options = {}) {
  const persist = STATE ? ` --persist-to "${STATE}"` : '';
  return execSync(`npx wrangler ${args}${persist}`, { cwd: API_DIR, encoding: 'utf8', ...options });
}

// One SQL statement on the local database -> its rows.
export const sql = (query) =>
  JSON.parse(wrangler(`d1 execute DB --local --json --command "${query}"`, { stdio: ['ignore', 'pipe', 'ignore'] }))[0].results;

// Test pictures from tests/pics. The two oversized ones are made on the spot instead of kept in git:
// only their size matters, since the API turns them away before looking inside.
const MADE = {
  'huge.bin': () => Buffer.alloc(150_003, 0xff),                                        // over 100 KB
  'huge.gif': () => Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(8_915_902)]),  // over 4 MB
};
export const pic = (name) => (MADE[name] ? MADE[name]() : readFileSync(join(API_DIR, 'tests', 'pics', name)));
