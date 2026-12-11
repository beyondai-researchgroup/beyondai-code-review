// Browser check of the EEG view with the baseline apart from the session (admin 4302, API 4312). Read-only, on ljuban01's Report session.
//   node ui-eeg-session.mjs <screenshot-dir> [researchId] [participantId]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { token } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const out = process.argv[2]; const RID = Number(process.argv[3] ?? 355); const PID = process.argv[4] ?? 'ljuban01';
fs.mkdirSync(out, { recursive: true });
let okN = 0, badN = 0; const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
const browser = await chromium.launch(); const errors = [];
for (const [lang, theme] of [['sr', 'dark'], ['en', 'light']]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|avatar/i.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(([t, r, id, l, th]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); localStorage.setItem('admin-lang', l); localStorage.setItem('admin-theme', th); sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, String(RID), lang, theme]);
  await page.goto(`${process.env.ADMIN_FE ?? 'http://localhost:4302'}/participants/${PID}`);
  await page.waitForSelector('.eeg-session-tabs', { timeout: 30000 });
  await page.locator('.eeg-session-tabs button').nth(1).click(); // Report = session 3
  await page.waitForSelector('[data-testid="eeg-baseline"]', { timeout: 30000 });
  await page.waitForSelector('[data-testid="eeg-averages-table"]', { timeout: 30000 });
  const tag = `${lang}-${theme}`;
  check(`${tag}: baseline is its own part with four activity cards (no pause)`, (await page.locator('.baseline-card').count()) === 4 && (await page.locator('.baseline-card[data-phase="REST"]').count()) === 0);
  check(`${tag}: every baseline card has a chart canvas`, (await page.locator('.baseline-card canvas').count()) === 4);
  check(`${tag}: the session is a separate part`, (await page.locator('[data-testid="eeg-session"]').count()) === 1);
  const rows = page.locator('[data-testid="eeg-averages-table"] tbody tr');
  check(`${tag}: the averages table has the whole session first, then the activities`, (await rows.count()) === 6 && (await rows.first().getAttribute('data-segment')) === 'ALL', String(await rows.count()));
  const allCells = await rows.first().locator('td').allInnerTexts();
  check(`${tag}: whole-session row has time, usable share, CLI and EI`, /\d+:\d\d/.test(allCells[1]) && /%/.test(allCells[2]) && /\d\.\d\d/.test(allCells.at(-2)) && /\d\.\d\d/.test(allCells.at(-1)), allCells.join(' | '));
  check(`${tag}: charts exist (waves and indices) in the session part`, (await page.locator('[data-testid="eeg-session"] canvas').count()) >= 4, String(await page.locator('[data-testid="eeg-session"] canvas').count()));
  check(`${tag}: the old combined view is not shown for a lab session`, (await page.locator('[data-testid="eeg-protocol-table"]').count()) === 0);
  check(`${tag}: no empty charts (the canvases have a size)`, await page.evaluate(() => [...document.querySelectorAll('[data-testid="eeg-session"] canvas, .baseline-card canvas')].every((c) => c.getBoundingClientRect().width > 100 && c.getBoundingClientRect().height > 80)));
  await page.screenshot({ path: `${out}/eeg-${tag}.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
check('no browser errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\n${okN} passed, ${badN} failed`); process.exit(badN ? 1 : 0);
