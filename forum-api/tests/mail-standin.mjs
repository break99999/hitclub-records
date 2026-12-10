// A stand-in for Resend's POST /emails, on http://localhost:8799. Keeps what it's sent in memory.
// GET /sent lists them; DELETE /sent forgets them. Addresses containing "fail" get a 500.
import { createServer } from 'node:http';

export function startStandin(port = 8799) {
  const sent = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const reply = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (req.method === 'POST' && req.url === '/emails') {
      const mail = JSON.parse(body);
      if ((mail.to || []).some((t) => t.includes('fail'))) return reply(500, { message: 'stand-in failure' });
      sent.push({ ...mail, auth: req.headers.authorization, ua: req.headers['user-agent'] });
      return reply(200, { id: 'standin-' + sent.length });
    }
    if (req.url === '/sent') {
      if (req.method === 'DELETE') sent.length = 0;
      return reply(200, sent);
    }
    reply(404, { message: 'not found' });
  });
  return new Promise((resolve) => server.listen(port, () => resolve({ sent, close: () => server.close() })));
}

// On its own, for trying the email pages by hand: node tests/mail-standin.mjs [minutes]
if (process.argv[1] && process.argv[1].endsWith('mail-standin.mjs')) {
  const minutes = Number(process.argv[2]) || 20;
  await startStandin();
  console.log(`mail stand-in on http://localhost:8799 for ${minutes} minutes`);
  setTimeout(() => process.exit(0), minutes * 60_000);
}
