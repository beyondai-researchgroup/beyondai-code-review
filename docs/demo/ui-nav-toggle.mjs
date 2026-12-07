// Browser check: the left menu can be hidden, the page takes the whole width, the choice survives a reload.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { token } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const out = process.argv[2] ?? 'shots'; fs.mkdirSync(out, { recursive: true });
let okN = 0, badN = 0;
const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, x); };
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
pg.on('pageerror', (e) => errors.push(e.message));
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
await pg.addInitScript(([t, r, id]) => { if (!localStorage.getItem('admin-token')) { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); } sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, '355']);
try {
  await pg.goto('http://localhost:4302/protocol-participants');
  await pg.waitForSelector('[data-testid="nav-toggle"]');
  const w = async () => (await pg.locator('.dashboard-content').boundingBox()).width;
  const navVisible = () => pg.locator('.dashboard-nav').isVisible();
  const w1 = await w();
  check('menu is visible by default', await navVisible());
  await pg.screenshot({ path: `${out}/nav-1-open.png` });
  await pg.click('[data-testid="nav-toggle"]');
  await pg.waitForTimeout(300);
  const w2 = await w();
  check('menu hidden after a click', !(await navVisible()));
  check('page is wider (about the 250 px of the menu)', w2 - w1 >= 200, `${Math.round(w1)} -> ${Math.round(w2)}`);
  check('toggle stays reachable', await pg.locator('[data-testid="nav-toggle"]').isVisible());
  const b = await pg.locator('[data-testid="nav-toggle"]').boundingBox(), c = await pg.locator('.dashboard-content h2').first().boundingBox();
  check('handle does not cover the page title', b.x + b.width <= c.x + 1, `${Math.round(b.x + b.width)} <= ${Math.round(c.x)}`);
  await pg.screenshot({ path: `${out}/nav-2-hidden.png` });
  // the handle does not move when the page is scrolled
  const before = await pg.locator('[data-testid="nav-toggle"]').boundingBox();
  await pg.evaluate(() => window.scrollTo(0, 100000));
  await pg.locator('.dashboard-content').evaluate((e) => e.scrollTo?.(0, 100000));
  await pg.waitForTimeout(200);
  const after = await pg.locator('[data-testid="nav-toggle"]').boundingBox();
  check('handle stays in place while scrolling', Math.abs(before.y - after.y) < 2 && after.y > 60 && after.y < 700, `${Math.round(before.y)} -> ${Math.round(after.y)} (scrollY ${await pg.evaluate(() => Math.round(window.scrollY))})`);
  await pg.screenshot({ path: `${out}/nav-3-scrolled.png` });
  await pg.evaluate(() => window.scrollTo(0, 0));
  await pg.reload();
  await pg.waitForSelector('[data-testid="nav-toggle"]');
  check('choice is remembered after a reload', !(await navVisible()));
  await pg.click('[data-testid="nav-toggle"]');
  await pg.waitForTimeout(300);
  check('menu comes back', await navVisible() && Math.abs((await w()) - w1) < 4);
} finally {
  await browser.close();
}
const bad = errors.filter((e) => !/Failed to load resource|avatar/i.test(e));
check('no page errors', bad.length === 0, bad.slice(0, 2).join(' | '));
console.log(`${okN} passed, ${badN} failed`);
process.exit(badN ? 1 : 0);
