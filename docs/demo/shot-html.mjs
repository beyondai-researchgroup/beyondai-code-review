// Screenshot of a local HTML file (e.g. a mail the fake relay caught). Usage: node shot-html.mjs <file.html> <out.png>
import { createRequire } from 'node:module';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const [html, png] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 700, height: 900 } });
await p.goto('file:///' + html);
await p.screenshot({ path: png, fullPage: true });
await b.close();
