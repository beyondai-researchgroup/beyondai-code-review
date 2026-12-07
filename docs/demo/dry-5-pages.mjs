// Screenshots of several admin pages for a research. Usage: node dry-5-pages.mjs <researchId> <outDir> <path> [<path> ...]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { token } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const [rid, out, ...paths] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
const page = await ctx.newPage();
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
await page.addInitScript(([t, r, id]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, rid]);
for (const p of paths) {
  await page.goto('http://localhost:4302/' + p.replace(/^[/]/, ''));
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `${out}/page-${p.replace(/\W+/g, '_')}.png`, fullPage: true });
  console.log('shot', p);
}
await browser.close();
