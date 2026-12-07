// Dry run, part 4: screenshots of the admin portal (participant matrix and the participant's page) for a research.
// Usage: node dry-4-admin-ui.mjs <researchId> <participantId> <outDir>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { token } from './dry-run-helpers.mjs';

const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const [rid, pid, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
await page.addInitScript(([t, r, id]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, rid]);
await page.goto('http://localhost:4302/protocol-participants');
await page.waitForTimeout(3500);
await page.screenshot({ path: `${out}/admin-matrix.png` });
await page.goto(`http://localhost:4302/protocol-participants/${pid}`);
await page.waitForTimeout(3500);
await page.screenshot({ path: `${out}/admin-participant.png`, fullPage: true });
console.log('errors:', errors.slice(0, 5));
await browser.close();
