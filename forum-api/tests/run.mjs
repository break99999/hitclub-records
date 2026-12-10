// Runs every forum API test against a throwaway copy of the API: `wrangler dev` on port 8789
// with its own database and picture store in .wrangler/test-*, so the `npm run dev` data is
// never touched and nothing goes to the live forum. Usage, in forum-api/: npm test
//
// Two rounds, each on a fresh database:
//   1. forum.mjs   sign-up, log-in, permissions, posting, moderation, spam limits
//   2. seed.mjs (demo people and threads), then avatars.mjs, images.mjs and email.mjs, with
//      Cloudflare's always-pass Turnstile test keys on and email going to mail-standin.mjs
//      instead of Resend.
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { API_DIR } from './env.mjs';

const PORT = 8789;
const API = `http://localhost:${PORT}`;
const PLAIN = { ALLOWED_ORIGINS: 'http://localhost:8096' };
const FULL = {
  ...PLAIN,
  TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
  TURNSTILE_SECRET: '1x0000000000000000000000000000000AA',
  SITE_URL: 'http://localhost:8096/forum/',
  RESEND_API_KEY: 'test-key',
  MAIL_API: 'http://localhost:8799',
};
const ROUNDS = [
  { name: 'plain', vars: PLAIN, scripts: ['forum.mjs'] },
  { name: 'demo', vars: FULL, scripts: ['seed.mjs', 'avatars.mjs', 'images.mjs', 'email.mjs'] },
];

// npx is a script on Windows, so commands go through the shell, as one string.
const quiet = { cwd: API_DIR, shell: true, env: { ...process.env, CI: '1' } };
const up = () => fetch(API + '/').then((r) => r.ok, () => false);
let server = null;

function stop() {
  if (!server) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  else try { process.kill(-server.pid, 'SIGTERM'); } catch { /* already gone */ }
  server = null;
}
process.on('SIGINT', () => { stop(); process.exit(130); });

async function startApi(state, vars) {
  // --var settings win over .dev.vars, so your own local settings don't change the tests.
  const command = [`npx wrangler dev --port ${PORT} --persist-to "${state}" --test-scheduled`,
    '--show-interactive-dev-session=false', ...Object.entries(vars).map(([k, v]) => `--var ${k}:${v}`)].join(' ');
  let log = '';
  server = spawn(command, { ...quiet, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
  server.stdout.on('data', (d) => { log += d; });
  server.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 180; i++) {
    if (await up()) return;
    if (server.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  stop();
  throw new Error('The test API didn’t start:\n' + log.slice(-3000));
}

if (await up()) {
  console.error(`Something is already answering on port ${PORT}. Stop it and run the tests again.`);
  process.exit(1);
}

const failed = [];
try {
  for (const round of ROUNDS) {
    const state = join(API_DIR, '.wrangler', 'test-' + round.name);
    rmSync(state, { recursive: true, force: true });
    const migrate = spawnSync(`npx wrangler d1 migrations apply DB --local --persist-to "${state}"`, { ...quiet, encoding: 'utf8' });
    if (migrate.status !== 0) throw new Error('Setting up the test database failed:\n' + migrate.stdout + migrate.stderr);
    await startApi(state, round.vars);
    for (const script of round.scripts) {
      console.log(`\n— ${script}`);
      const res = spawnSync(process.execPath, [join(API_DIR, 'tests', script)], {
        stdio: 'inherit',
        env: { ...process.env, FORUM_TEST_API: API, FORUM_TEST_STATE: state },
      });
      if (res.status !== 0) failed.push(script);
    }
    stop();
  }
} catch (err) {
  stop();
  console.error('\n' + err.message);
  process.exit(1);
}

console.log(failed.length ? `\nFailed: ${failed.join(', ')}` : '\nAll tests passed.');
process.exit(failed.length ? 1 : 0);
