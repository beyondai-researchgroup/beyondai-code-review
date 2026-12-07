// Browser check: the EEG glance and the Details button on "Sesije u laboratoriji", and NASA-TLX in the Results of a lab research (admin 4302,
// API 4312). Read-only.   node ui-lab-eeg-tlx.mjs <screenshot-dir> [researchId] [participantId]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { token, admin } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const out = process.argv[2]; const RID = Number(process.argv[3] ?? 355); const PID = process.argv[4] ?? 'ljuban01';
fs.mkdirSync(out, { recursive: true });
let okN = 0, badN = 0; const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };

// ---- API ----------------------------------------------------------------------------------------------------------------------------------------
const cond = (await admin('GET', `/results/tlx?researchId=${RID}&mode=conditions`)).json;
check('API: TLX per condition has Report and the introduction, no weighted score', Array.isArray(cond.conditions) && cond.conditions.some((c) => c.code === 'REPORT') && cond.hasWeighted === false && !cond.dimensions.includes('WeightedTLX'), JSON.stringify(cond).slice(0, 300));
const report = cond.conditions.find((c) => c.code === 'REPORT');
check('API: the Report mean of Raw TLX is the stored value', report?.stats.RawTLX.mean === 25 && report.n === 1, JSON.stringify(report?.stats?.RawTLX));
const raw = (await admin('GET', `/results/tlx?researchId=${RID}&mode=raw`)).json;
check('API: raw rows carry the condition', raw.every((r) => ['INTRO', 'AI', 'REPORT', 'HYBRID'].includes(r.Condition)), JSON.stringify(raw.map((r) => r.Condition)));
const sa = (await admin('GET', `/eeg/${PID}/session-analysis?sessionId=3`)).json;
check('API: session analysis has four baseline activities and a session', sa.recognized && sa.baseline.phases.length === 4 && sa.session && sa.session.segments.length === 5);

const browser = await chromium.launch(); const errors = [];
const open = async (lang = 'sr', theme = 'dark') => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } }); const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|avatar/i.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(([t, r, id, l, th]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); localStorage.setItem('admin-lang', l); localStorage.setItem('admin-theme', th); sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, String(RID), lang, theme]);
  return { ctx, page };
};

// ---- lab page ---------------------------------------------------------------------------------------------------------------------------------------
{
  const { ctx, page } = await open('sr', 'dark');
  await page.goto('http://localhost:4302/lab-sessions');
  await page.waitForSelector(`[data-participant="${PID}"] [data-testid="sr-eeg"]`, { timeout: 30000 });
  const chip = page.locator(`[data-participant="${PID}"] [data-testid="sr-eeg"]`).first();
  const txt = await chip.innerText();
  check('lab page: the EEG chip is one glance (weakest baseline activity, session)', /^EEG: baseline najslabije \d+% \(.+\) · sesija \d+%/.test(txt), txt);
  check('lab page: the pause is never named in the glance', !/pauza/i.test(txt));
  check('lab page: the chip is green for full usable shares', (await chip.getAttribute('class')).includes('sr-chip--ok'), await chip.getAttribute('class'));
  const btn = page.locator(`[data-participant="${PID}"] [data-testid="lab-details"]`).first();
  check('lab page: a Details button on the finished session', (await btn.count()) === 1 && /Detalji/.test(await btn.innerText()));
  await btn.click();
  await page.waitForSelector(`[data-details="${PID}:3"] [data-testid="session-result"]`, { timeout: 20000 });
  const full = page.locator(`[data-details="${PID}:3"]`);
  check('details: the full card with the comment and the EEG table', (await full.locator('[data-testid="sr-comment"]').count()) === 1 && (await full.locator('.sr-eeg-table tbody tr').count()) === 5, String(await full.locator('.sr-eeg-table tbody tr').count()));
  check('details: the EEG table has four baseline activities and the task, no pause', (await full.locator('.sr-eeg-table tr[data-phase="REST"]').count()) === 0 && /Prekucavanje|Čitanje/.test(await full.innerText()));
  await page.screenshot({ path: `${out}/lab-details.png`, fullPage: true });
  await btn.click();
  check('details: the button hides them again', (await page.locator(`[data-details="${PID}:3"]`).count()) === 0 && /Detalji/.test(await btn.innerText()));
  await ctx.close();
}

// ---- NASA-TLX in the Results -------------------------------------------------------------------------------------------------------------------------
for (const [lang, theme] of [['sr', 'dark'], ['en', 'light']]) {
  const { ctx, page } = await open(lang, theme);
  await page.goto('http://localhost:4302/overview');
  await page.waitForSelector('app-dashboard-shell, nav', { timeout: 30000 });
  // open the Results group of the menu
  await page.locator('nav').getByText(lang === 'sr' ? 'REZULTATI' : 'RESULTS', { exact: false }).first().click();
  const entry = page.locator('nav a[href="/results/tlx"]');
  await entry.waitFor({ timeout: 15000 });
  check(`${lang}: NASA-TLX is in the Results menu of a lab research`, (await entry.count()) === 1);
  await entry.click();
  await page.waitForSelector('[data-testid="tlx-conditions-table"]', { timeout: 20000 });
  const heads = await page.locator('[data-testid="tlx-conditions-table"] thead th').allInnerTexts();
  check(`${lang}: conditions are the columns (Report, introduction)`, heads.some((h) => /report/i.test(h)) && heads.length >= 3, heads.join(' | '));
  const tableText = await page.locator('[data-testid="tlx-conditions-table"]').innerText();
  check(`${lang}: no weighted score anywhere on the page`, !/Weighted TLX/i.test(await page.locator('body').innerText()), '');
  check(`${lang}: Raw TLX of Report is 25.0`, /25\.0/.test(tableText), tableText.slice(0, 300));
  check(`${lang}: a chart of the scales by condition`, (await page.locator('.tlx-chart canvas').count()) === 1);
  const rawHeads = await page.locator('app-raw-table th').allInnerTexts();
  check(`${lang}: the raw table has a Condition column and no weighted column`, rawHeads.some((h) => /Condition/i.test(h)) && !rawHeads.some((h) => /Weighted/i.test(h)), rawHeads.join(' | '));
  await page.screenshot({ path: `${out}/tlx-${lang}-${theme}.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
check('no browser errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\n${okN} passed, ${badN} failed`); process.exit(badN ? 1 : 0);
