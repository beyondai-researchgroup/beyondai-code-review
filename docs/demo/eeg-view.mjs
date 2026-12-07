import { createRequire } from 'node:module';
import { token } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const b = await chromium.launch(); const page = await (await b.newContext({ viewport: { width: 1500, height: 1100 } })).newPage();
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
await page.addInitScript(([t, r]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); sessionStorage.setItem('admin-selected-research', '343'); }, [token, researcher]);
await page.goto('http://localhost:4302/eeg-live');
await page.waitForTimeout(2000); await page.click('.monitor-toggle'); await page.waitForTimeout(1500); await page.click('.monitor-toggle'); console.log('toggled');
for (let i = 0; i < 4; i++) { await page.waitForTimeout(3000); console.log(i, (await page.locator('.live-status').innerText()).replace(/\s+/g, ' | ')); }
await page.screenshot({ path: 'C:/Users/Andrej/AppData/Local/Temp/claude/6c1ebbe9342ac194/4a54bbef-d41d-46df-90ae-1f8ab90d5834/scratchpad/eeg-view.png' });
await b.close();
