// Serves the files of ./media over http (with Range support, so the browser can seek) for the intro video of the demo research.
// Usage: node static-media.mjs [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'media');
const port = Number(process.argv[2] ?? 4390);
const TYPES = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.pdf': 'application/pdf' };

http.createServer((req, res) => {
  const name = path.basename(decodeURIComponent((req.url ?? '').split('?')[0]));
  const file = path.join(dir, name);
  if (!name || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end('not found');
    return;
  }
  const size = fs.statSync(file).size;
  const type = TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '');
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' };
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Number(range[2]) : size - 1;
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    fs.createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, 'Content-Length': size });
  fs.createReadStream(file).pipe(res);
}).listen(port, () => console.log('[static-media] http://localhost:' + port + '/'));
