// Browser check of the post-session results page: dropdown entry, PR and mode columns, filters alone and together, clear, export, details modal.
// Throwaway participants in research 355 (removed). Usage: node ui-post-session-results.mjs <screenshot-dir>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { admin, psql, token, purgeParticipant } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const out = process.argv[2] ?? 'shots'; fs.mkdirSync(out, { recursive: true });
const RID = 355, IDS = ['tmp-ps1', 'tmp-ps2', 'tmp-ps3'];
let okN = 0, badN = 0;
const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, x); };
for (const p of IDS) purgeParticipant(RID, p);
const prs = psql(`SELECT "Id" FROM "ResearchPrConfig" WHERE "ResearchId" = ${RID} AND NOT "IsIntro" ORDER BY "Id" LIMIT 2`).split('\n').map(Number);
await admin('POST', '/participants/import', { researchId: RID, participants: IDS.map((p) => ({ participantId: p, language: 'sr' })), tasks: [] });
const ins = (pid, sid, pr, ans) => {
  const g = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = '${pid}'`);
  psql(`INSERT INTO "ParticipantSession" ("ParticipantId","ParticipantGuid","ResearchId","SessionId","SequenceOrder","PrConfigId","IsFinished") VALUES ('${pid}','${g}',${RID},${sid},${sid === 3 ? 1 : 2},${pr},TRUE);
        INSERT INTO "PostSessionResponse" ("ParticipantId","ParticipantGuid","SessionId","Language","Answers") VALUES ('${pid}','${g}',${sid},'sr','${JSON.stringify(ans)}');`);
};
const a = (q1, extra = {}) => ({ v: 2, q1, q2: 4, q6: 3, q4_prior: 2, q4_main: 'docs', ...extra });
ins('tmp-ps1', 3, prs[0], a(5, { q4_docs: 5 }));
ins('tmp-ps1', 4, prs[1], a(4, { q4_docs: 3, q4_ai: 4, q4_main: 'ai' }));
ins('tmp-ps2', 4, prs[0], a(3, { q4_docs: 2, q4_ai: 5, q4_main: 'ai' }));
ins('tmp-ps2', 3, prs[1], a(2, { q4_docs: 4 }));
ins('tmp-ps3', 3, prs[0], a(1, { q4_docs: 1 }));

const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
const pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
pg.on('pageerror', (e) => errors.push(e.message));
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
await pg.addInitScript(([t, r, id]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, String(RID)]);
try {
  await pg.goto('http://localhost:4302/results/questionnaires');
  await pg.waitForSelector('app-select', { timeout: 20000 });
  // choose the post-session entry in the dropdown
  const dd = pg.locator('.filter-row app-select').first();
  await dd.click();
  const opt = pg.locator('.app-select__option').filter({ hasText: /Post-session/i }).first();
  check('dropdown lists the post-session questionnaire', (await opt.count()) > 0);
  await opt.click();
  await pg.waitForSelector('[data-testid="ps-table"]', { timeout: 15000 });
  const rowsCount = () => pg.locator('[data-testid="ps-table"] tbody tr').count();
  const total = await rowsCount();
  check('table loaded with PR and mode columns', (await pg.locator('[data-testid="ps-table"] th.accent-col').count()) === 2 && total >= 6, 'rows ' + total);
  check('count line', /Prikazano odgovora: \d+ od \d+/.test(await pg.locator('[data-testid="ps-count"]').innerText()), await pg.locator('[data-testid="ps-count"]').innerText());
  check('AI mode and Report chips present', (await pg.locator('.mode-chip--HYBRID').count()) >= 2 && (await pg.locator('.mode-chip--REPORT').count()) >= 3);
  await pg.screenshot({ path: `${out}/ps-1-all.png`, fullPage: true });

  const pickFrom = async (idx, text) => {
    await pg.locator('[data-testid="ps-filters"] app-select').nth(idx).click();
    await pg.locator('.app-select__option').filter({ hasText: text }).first().click();
    await pg.waitForTimeout(700);
  };
  await pickFrom(1, /AI mode/);
  const n1 = await rowsCount();
  check('mode filter alone: only AI mode rows', n1 >= 2 && n1 < total && (await pg.locator('[data-testid="ps-table"] tbody tr:not([data-mode="HYBRID"])').count()) === 0, 'rows ' + n1);
  await pg.screenshot({ path: `${out}/ps-2-mode.png`, fullPage: true });
  await pg.locator('[data-testid="ps-clear"]').click();
  await pg.waitForTimeout(700);
  check('clear restores all rows', (await rowsCount()) === total);
  await pickFrom(0, /^PR-[0-9]/);
  const n2 = await rowsCount();
  const prSet = await pg.locator('[data-testid="ps-table"] tbody tr').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-pr')))]);
  check('PR filter alone: a single PR', n2 < total && prSet.length === 1, 'rows ' + n2 + ' prs ' + prSet);
  await pickFrom(1, /Report/);
  const n3 = await rowsCount();
  const modes = await pg.locator('[data-testid="ps-table"] tbody tr').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-mode')))]);
  check('PR and mode together', n3 <= n2 && modes.length === 1 && modes[0] === 'REPORT', 'rows ' + n3);
  await pg.screenshot({ path: `${out}/ps-3-both.png`, fullPage: true });
  // export respects the filters
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.locator('[data-testid="ps-export"]').click()]);
  const csv = fs.readFileSync(await dl.path(), 'utf8').trim().split('\n');
  check('CSV has the filtered rows only', csv.length - 1 === n3 && csv.slice(1).every((l) => /Report/.test(l)), `${csv.length - 1} vs ${n3}`);
  // details modal
  await pg.locator('[data-testid="ps-table"] tbody tr').first().locator('button').click();
  await pg.waitForSelector('.post-session-modal', { timeout: 5000 });
  check('answers modal opens', true);
  await pg.keyboard.press('Escape');
  await pg.locator('.chart-modal__close').click().catch(() => {});
  // English + light theme screenshot
  await pg.evaluate(() => localStorage.setItem('admin-lang', 'en')).catch(() => {});
} finally {
  await browser.close();
  for (const p of IDS) purgeParticipant(RID, p);
}
const bad = errors.filter((e) => !/Failed to load resource|avatar/i.test(e));
check('no page errors', bad.length === 0, bad.slice(0, 2).join(' | '));
console.log(`${okN} passed, ${badN} failed`);
process.exit(badN ? 1 : 0);
