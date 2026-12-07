// Browser check of the session results shown right after a laboratory session (admin 4302, admin API 4312). Read-only: it only looks at a
// participant whose session is finished.   node ui-session-result.mjs <screenshot-dir> [researchId] [participantId]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { token } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const out = process.argv[2]; const RID = Number(process.argv[3] ?? 355); const PID = process.argv[4] ?? 'ljuban01';
fs.mkdirSync(out, { recursive: true });
let okN = 0, badN = 0; const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
const browser = await chromium.launch(); const errors = [];
const open = async ({ lang = 'sr', theme = 'dark' } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1300 } }); const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|avatar/i.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(([t, r, id, l, th]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); localStorage.setItem('admin-lang', l); localStorage.setItem('admin-theme', th); sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, String(RID), lang, theme]);
  return { ctx, page };
};
{
  const { ctx, page } = await open();
  await page.goto(`http://localhost:4302/protocol-participants/${PID}`);
  await page.waitForSelector('[data-testid="tl-sessions"]', { timeout: 30000 });
  if ((await page.locator('[data-testid="lab-substeps"]').count()) === 0) await page.locator('[data-testid="tl-sessions-toggle"]').click();
  await page.waitForSelector('[data-testid="session-result"]', { timeout: 20000 });
  const card = page.locator('[data-testid="session-result"]').first();
  const text = await card.innerText();
  check('participant page: a result card sits under the finished session', true);
  check('card: decision, review time and NASA-TLX score are shown', /PR (prihvaćen|odbijen)/.test(text) && /pregled trajao/.test(text) && /NASA-TLX/i.test(text), text.slice(0, 200));
  check('card: the comment given with the decision is shown', (await page.locator('[data-testid="sr-comment"]').count()) === 1);
  check('card: the EEG block says the recording arrived and gives the usable share per window', /EEG/.test(text) && (await page.locator('.sr-eeg-table tbody tr').count()) >= 2);
  check('card: the criterion used for "usable" is stated', /iskoristivo =/.test(await page.locator('[data-testid="sr-eeg-block"]').innerText()));
  await page.screenshot({ path: `${out}/participant-result-dark.png`, fullPage: true });
  await page.locator('[data-testid="sr-answers"]').click();
  await page.waitForSelector('.post-session-modal', { timeout: 10000 });
  check('card: "show answers" opens the post-session questionnaire', (await page.locator('.post-session-row').count()) >= 4);
  await page.locator('.chart-modal__close').click();
  await ctx.close();
}
{
  const { ctx, page } = await open({ lang: 'en', theme: 'light' });
  await page.goto('http://localhost:4302/lab-sessions');
  await page.waitForSelector('[data-testid="session-result-compact"]', { timeout: 30000 });
  const chips = page.locator(`[data-participant="${PID}"] [data-testid="session-result-compact"]`).first();
  const t = await chips.innerText();
  check('lab sessions page: one line of chips per finished session', /PR (accepted|rejected)/.test(t) && /TLX/.test(t) && /EEG/.test(t), t);
  check('lab sessions page: chips for review time and questionnaire', (await chips.locator('[data-testid="sr-duration"]').count()) === 1 && (await chips.locator('[data-testid="sr-post"]').count()) === 1);
  await page.screenshot({ path: `${out}/lab-page-light-en.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
check('no browser errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\n${okN} passed, ${badN} failed`); process.exit(badN ? 1 : 0);
