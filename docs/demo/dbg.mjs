import { createRequire } from 'node:module';
import { token } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }); const page = await ctx.newPage();
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
await page.addInitScript(([t, r, id]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, '343']);
page.on('console', (m) => console.log('console:', m.text().slice(0, 150)));
await page.goto('http://localhost:4302/protocol-participants'); await page.waitForTimeout(3500);
const n = await page.locator('app-select').count();
for (let i = 0; i < n; i++) {
  const t = page.locator('app-select').nth(i).locator('button').first();
  console.log(i, 'disabled', await t.isDisabled(), 'text', (await t.innerText()).slice(0, 30));
}
const t = page.locator('app-select').nth(0).locator('button').first();
const bb = await page.locator('app-select').nth(0).locator('button').first().boundingBox(); console.log('bb', JSON.stringify(bb));
console.log('at point:', await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + e.className : null; }, [bb.x + bb.width / 2, bb.y + bb.height / 2]));
await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.waitForTimeout(500);
console.log('after mouse click open:', await page.locator('.app-select--open').count());
console.log('open class', await page.locator('app-select').nth(0).locator('.app-select--open').count(), 'panels', await page.locator('.app-select__panel').count());
const box = await page.locator('.app-select__panel').first().boundingBox().catch(() => null);
console.log('box', JSON.stringify(box));
await page.screenshot({ path: 'C:/Users/Andrej/AppData/Local/Temp/claude/6c1ebbe9342ac194/4a54bbef-d41d-46df-90ae-1f8ab90d5834/scratchpad/shots4/dd.png' });
await b.close();
