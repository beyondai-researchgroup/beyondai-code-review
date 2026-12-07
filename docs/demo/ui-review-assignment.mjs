// Browser check: Participants page shows what each participant is assigned (PR and mode), a PR x mode table, and filters (same-session match).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { admin, token, purgeParticipant } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const out = process.argv[2] ?? 'shots'; fs.mkdirSync(out, { recursive: true });
const RID = 355, IDS = ['tmp-ra1', 'tmp-ra2', 'tmp-ra3'];
let okN = 0, badN = 0;
const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, x); };
for (const p of IDS) purgeParticipant(RID, p);
await admin('POST', '/participants/import', { researchId: RID, participants: IDS.map((p) => ({ participantId: p, language: 'sr' })), tasks: [] });
const browser = await chromium.launch();
const errors = [];
const pg = await (await browser.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
pg.setDefaultTimeout(8000);
pg.on('pageerror', (e) => errors.push(e.message));
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
await pg.addInitScript(([t, r, id]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, String(RID)]);
const rows = () => pg.locator('tbody tr[data-testid], tr:has([data-testid="review-cell"])').count();
const pick = async (idx, text) => { await pg.locator('[data-testid="review-filters"] app-select').nth(idx).click(); await pg.locator('.app-select__option').filter({ hasText: text }).first().click(); await pg.waitForTimeout(400); };
try {
  await pg.goto('http://localhost:4302/protocol-participants');
  await pg.waitForSelector('[data-testid="review-cell"]', { timeout: 20000 });
  const total = await rows();
  check('assigned column has a cell for every participant', total >= 4, 'rows ' + total);
  const tmp = pg.locator('tr', { hasText: 'tmp-ra2' });
  const txt = await tmp.locator('[data-testid="review-cell"]').innerText();
  check('right after the import: PR-5 / Report and PR-9 / AI mode', /PR-5[\s\S]*Report[\s\S]*PR-9[\s\S]*AI mode/.test(txt), txt.replace(/\s+/g, ' '));
  check('PR x mode table', (await pg.locator('[data-testid="review-combos"] tbody tr').count()) >= 2);
  await pg.screenshot({ path: `${out}/pa-1.png`, fullPage: true });
  await pick(0, /PR-9/);
  const nPr = await rows();
  check('PR filter alone', nPr === total, `${nPr} of ${total}`);
  await pick(1, /^Report/);
  check('PR-9 + Report: nobody (same session must match both)', (await rows()) === 0);
  await pg.locator('[data-testid="review-clear"]').click();
  await pg.waitForTimeout(400);
  await pick(0, /PR-5/);
  await pick(1, /^Report/);
  check('PR-5 + Report: everybody', (await rows()) === total);
  await pg.screenshot({ path: `${out}/pa-2.png`, fullPage: true });
} finally {
  await browser.close();
  for (const p of IDS) purgeParticipant(RID, p);
}
const bad = errors.filter((e) => !/Failed to load resource|avatar/i.test(e));
check('no page errors', bad.length === 0, bad.slice(0, 2).join(' | '));
console.log(`${okN} passed, ${badN} failed`);
process.exit(badN ? 1 : 0);
