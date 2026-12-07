// Browser check: Results > "Rezultati sesija" (list of lab sessions) and the details page with a session switch. Read-only.
//   node ui-results-sessions.mjs <screenshot-dir> [researchId] [participantId]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { token } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const out = process.argv[2]; const RID = Number(process.argv[3] ?? 355); const PID = process.argv[4] ?? 'ljuban01';
fs.mkdirSync(out, { recursive: true });
let okN = 0, badN = 0; const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
const browser = await chromium.launch(); const errors = [];
const open = async (lang, theme) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } }); const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|avatar/i.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(([t, r, id, l, th]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); localStorage.setItem('admin-lang', l); localStorage.setItem('admin-theme', th); sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, String(RID), lang, theme]);
  return { ctx, page };
};
for (const [lang, theme] of [['sr', 'dark'], ['en', 'light']]) {
  const { ctx, page } = await open(lang, theme);
  await page.goto('http://localhost:4302/overview');
  const nav = page.locator('[data-testid="nav-session-results"]');
  // the Results group opens by itself on a results page; open it by hand from here
  if (!(await nav.count())) await page.getByText(lang === 'sr' ? 'Rezultati' : 'Results', { exact: true }).first().click();
  await nav.waitFor({ timeout: 20000 }).catch(async () => { await page.screenshot({ path: `${out}/dbg.png` }); console.log((await page.locator("nav").innerText()).slice(0, 600)); process.exit(2); });
  check(`${lang}: the menu has the session results entry, first in Results`, (await nav.count()) === 1 && /Rezultati sesija|Session results/.test(await nav.innerText()));
  await nav.click();
  await page.waitForSelector('[data-testid="sessions-table"]', { timeout: 20000 });
  const row = page.locator(`tr[data-row="${PID}:3"]`);
  check(`${lang}: the finished session is a row with participant, condition and result chips`, (await row.count()) === 1 && /Report/.test(await row.innerText()) && (await row.locator('[data-testid="session-result"], .sr-chip').count()) > 0, await page.locator('table').innerText());
  check(`${lang}: a visible Details link on the row`, (await row.locator('[data-testid="session-details-link"]').count()) === 1);
  await page.screenshot({ path: `${out}/list-${lang}-${theme}.png`, fullPage: true });
  // filter: only unfinished must hide it
  await page.locator('[data-testid="only-finished"]').uncheck({ force: true }).catch(() => {});
  await row.locator('[data-testid="session-details-link"]').click();
  await page.waitForSelector('[data-testid="session-switch"]', { timeout: 20000 });
  check(`${lang}: details URL carries participant and session`, page.url().includes(`/results/sessions/${PID}`) && /session=3/.test(page.url()), page.url());
  await page.waitForSelector('[data-testid="session-result"]', { timeout: 20000 });
  check(`${lang}: the full result card is shown`, (await page.locator('[data-testid="session-result"]').count()) >= 1);
  await page.waitForSelector('app-eeg-session-view', { timeout: 20000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/details-${lang}-${theme}.png`, fullPage: true });
  const labels = await page.locator('[data-testid="session-switch"] label').allInnerTexts();
  check(`${lang}: the session switch lists the review sessions`, labels.length >= 2, labels.join('|'));
  if (labels.length >= 2) {
    await page.locator('[data-testid="session-switch"] label').nth(labels.findIndex((l) => !/Report/.test(l))).click();
    await page.waitForTimeout(800);
    check(`${lang}: switching the session changes the URL`, /session=4/.test(page.url()) || /session=2/.test(page.url()), page.url());
    await page.screenshot({ path: `${out}/details-other-${lang}-${theme}.png`, fullPage: true });
  }
  await page.locator('[data-testid="back-to-list"]').click();
  await page.waitForSelector('[data-testid="sessions-table"]', { timeout: 20000 });
  check(`${lang}: back to the list`, page.url().endsWith('/results/sessions'));
  await ctx.close();
}
check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(`\n${okN} passed, ${badN} failed`);
process.exit(badN ? 1 : 0);
