// A stand-in for the Apps Script mail relay (dry runs only): accepts the same POST the mailer sends, keeps every message in memory
// and in a JSON-lines file, and answers {ok:true}. GET /messages returns them, DELETE /messages clears them.
// Usage: node fake-mail-relay.mjs [port] [outFile]
import http from 'node:http';
import fs from 'node:fs';

const port = Number(process.argv[2] ?? 4399);
const out = process.argv[3] ?? null;
const messages = [];

http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/messages') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(messages));
    return;
  }
  if (req.method === 'DELETE' && req.url === '/messages') {
    messages.length = 0;
    res.writeHead(200).end('{}');
    return;
  }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    try {
      const m = JSON.parse(body || '{}');
      delete m.secret;
      m.receivedAt = new Date().toISOString();
      messages.push(m);
      if (out) fs.appendFileSync(out, JSON.stringify(m) + '\n');
      console.log('[fake-relay] mail to', m.to, '|', m.subject);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    } catch (err) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: String(err) }));
    }
  });
}).listen(port, () => console.log('[fake-relay] listening on', port));
