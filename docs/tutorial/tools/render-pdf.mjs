// Renders every page of a PDF to PNG (for checking the layout) using pdf.js inside Chromium.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';

const NASA = 'C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin';
const { chromium } = createRequire(`${NASA}/package.json`)('playwright');
const pdfFile = path.resolve(process.argv[2]);
const outDir = path.resolve(process.argv[3] || 'pdfpages');
fs.mkdirSync(outDir, { recursive: true });
const PDFJS = 'C:/Users/Andrej/Documents/sheets-andrejkatin/node_modules/pdfjs-dist/build';

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  let f = null; let type = 'text/plain';
  if (u === '/doc.pdf') { f = pdfFile; type = 'application/pdf'; }
  else if (u === '/pdf.js') { f = path.join(PDFJS, 'pdf.min.js'); type = 'text/javascript'; }
  else if (u === '/pdf.worker.js') { f = path.join(PDFJS, 'pdf.worker.min.js'); type = 'text/javascript'; }
  else if (u === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html><body></body></html>'); return; }
  if (!f) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': type }); res.end(fs.readFileSync(f));
}).listen(0);
const port = server.address().port;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${port}/`);
await page.addScriptTag({ url: '/pdf.js' });
const pages = await page.evaluate(async () => {
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.js';
  const doc = await pdfjsLib.getDocument('/doc.pdf').promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    const vp = p.getViewport({ scale: 1.1 });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    out.push(c.toDataURL('image/png'));
  }
  return out;
});
pages.forEach((d, i) => fs.writeFileSync(path.join(outDir, `p${i + 1}.png`), Buffer.from(d.split(',')[1], 'base64')));
console.log('pages', pages.length);
await browser.close();
server.close();
