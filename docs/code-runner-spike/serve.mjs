// Static server for the spike: correct MIME types, optional gzip like a CDN would do (reports compressed sizes too).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), 'public');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.dll': 'application/octet-stream', '.dat': 'application/octet-stream' };
const PORT = Number(process.env.PORT || 4410);
let served = 0;
http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/__stats') { res.end(JSON.stringify({ served })); return; }
  const file = path.join(root, url === '/' ? 'index.html' : url);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end('nf'); return; }
  const raw = fs.readFileSync(file);
  const ext = path.extname(file);
  const headers = { 'content-type': types[ext] || 'application/octet-stream', 'cache-control': 'no-store' };
  const gz = (req.headers['accept-encoding'] || '').includes('gzip') && !['.png'].includes(ext);
  const body = gz ? zlib.gzipSync(raw, { level: 6 }) : raw;
  if (gz) headers['content-encoding'] = 'gzip';
  served += body.length;
  res.writeHead(200, headers).end(body);
}).listen(PORT, () => console.log('spike server on ' + PORT));
