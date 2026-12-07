// Browser check (Playwright, real local servers) of the reference-review queue, from the participant's side and the researcher's.
//   node ui-ref-reviewer.mjs <screenshot-dir> <researchId> <participantId>
// Needs a FRESH research made by seed-reference-reviewer.mjs (admin API :4312, Code Review backend :5000 and app :4202, admin app :4302).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { token, psql, sleep } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');

const out = process.argv[2];
const RID = Number(process.argv[3]);
const PID = process.argv[4];
fs.mkdirSync(out, { recursive: true });
let okN = 0, badN = 0;
const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, x); };

const guid = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = '${PID}'`);
const linkToken = psql(`SELECT "Token" FROM "SurveyAccessToken" WHERE "ParticipantGuid" = '${guid}' AND "SurveyType" = 'CODE_REVIEW'`);
const link = `http://localhost:4202/?link=${linkToken}`;
const row = (n) => psql(`SELECT "ReviewAttempts", "IsFinished"::text FROM "ParticipantSession" WHERE "ParticipantGuid" = '${guid}' AND "SessionId" = ${10 + n}`).split('|');

const browser = await chromium.launch();
const errors = [];
const newPage = async (w = 1400, h = 950) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|avatar/i.test(m.text())) errors.push(m.text()); });
  return pg;
};

// ---- participant: the list screen -----------------------------------------------------------------------------------------------------
let page = await newPage();
await page.goto(link);
await page.waitForSelector('[data-testid="queue-ready"]', { timeout: 30000 });
check('the participant sees the queue screen, no id form', (await page.locator('input#participantId').count()) === 0);
check('it says PR 1 of 10', /1 od 10/.test(await page.locator('[data-testid="queue-progress"]').innerText()), await page.locator('[data-testid="queue-progress"]').innerText());
check('10 progress dots, none done', (await page.locator('.queue-dot').count()) === 10 && (await page.locator('.queue-dot--done').count()) === 0);
check('the note says the time is measured', /meri/.test(await page.locator('[data-testid="queue-ready"]').innerText()));
check('no PR is loaded yet (no start without a click): attempts still 0', row(1)[0] === '0');
check('the time is not shown as NASA-TLX anywhere on the page', !/NASA|TLX/i.test(await page.locator('body').innerText()));
await page.screenshot({ path: `${out}/queue-ready.png` });

// ---- start PR 1 (Report): the PR appears and the measurement starts ------------------------------------------------------------------------
await page.click('[data-testid="queue-start"]');
await page.waitForSelector('.finish-btn', { timeout: 60000 });
await sleep(800);
check('PR 1 is loaded; attempt 1 recorded', row(1)[0] === '1', row(1).join('|'));
await page.screenshot({ path: `${out}/pr1-report.png` });

// ---- the browser is closed in the middle: a new tab with the same link continues PR 1 ---------------------------------------------------------
await page.context().close();
page = await newPage();
await page.goto(link);
await page.waitForSelector('[data-testid="queue-ready"]', { timeout: 30000 });
check('after closing the browser the same PR 1 is offered, marked as interrupted', /1 od 10/.test(await page.locator('[data-testid="queue-progress"]').innerText()) && (await page.locator('[data-testid="queue-interrupted"]').count()) === 1);
check('the button now says continue', /Nastavi/.test(await page.locator('[data-testid="queue-start"]').innerText()));
await page.click('[data-testid="queue-start"]');
await page.waitForSelector('.finish-btn', { timeout: 60000 });
await sleep(800);
check('attempt 2 recorded', row(1)[0] === '2', row(1).join('|'));

// ---- decide ---------------------------------------------------------------------------------------------------------------------------------
await page.click('.finish-btn');
await page.waitForSelector('.modal-textarea', { timeout: 15000 });
await page.fill('.modal-textarea', 'Browser test: the lock expiry is shared by all wallets.');
await page.click('.modal-btn--reject');
await page.waitForSelector('[data-testid="queue-saved"]', { timeout: 30000 });
const savedText = await page.locator('[data-testid="queue-saved"]').innerText();
check('after the decision: "decision saved", 1 of 10, no NASA-TLX steps', /1 od 10/.test(savedText) && !/NASA|TLX|upitnik/i.test(await page.locator('.modal-dialog').innerText()), savedText.replace(/\n/g, ' | '));
await page.screenshot({ path: `${out}/decision-saved.png` });
await page.waitForFunction(() => { const b = document.querySelector('[data-testid="queue-saved"] .continue-btn'); return b && !b.disabled; }, null, { timeout: 30000 });
check('PR 1 is finished in the database', row(1)[1] === 'true');
await page.click('[data-testid="queue-saved"] .continue-btn');

// ---- back on the list: PR 2, in the AI mode ------------------------------------------------------------------------------------------------
await page.waitForSelector('[data-testid="queue-ready"]', { timeout: 30000 });
check('the list shows PR 2 of 10 with 1 done', /2 od 10/.test(await page.locator('[data-testid="queue-progress"]').innerText()) && (await page.locator('.queue-dot--done').count()) === 1);
check('PR 2 does not start by itself', row(2)[0] === '0');
await page.click('[data-testid="queue-start"]');
await page.waitForSelector('.finish-btn', { timeout: 60000 });
await sleep(800);
check('PR 2 in AI mode: the chat button is there', (await page.locator('.hybrid-chat-toggle, [data-testid="hybrid-chat-toggle"], button:has-text("Pitaj AI")').count()) >= 1);
await page.screenshot({ path: `${out}/pr2-ai-mode.png` });
await page.context().close();

// ---- researcher: the editor of the protocol, and the times --------------------------------------------------------------------------------
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
const adminPage = await newPage(1500, 1000);
await adminPage.addInitScript(([t, r, id]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, String(RID)]);
await adminPage.goto('http://localhost:4302/protocol');
await adminPage.waitForSelector('[data-testid="review-queue"]', { timeout: 30000 });
check('the protocol editor shows the queue with 10 rows', (await adminPage.locator('[data-testid="queue-row"]').count()) === 10);
check('the rows are locked (a participant has started)', await adminPage.locator('[data-testid="queue-add-all"]').count() === 0);
await adminPage.locator('[data-testid="review-queue"]').scrollIntoViewIfNeeded();
await adminPage.screenshot({ path: `${out}/admin-queue-editor.png` });

await adminPage.goto('http://localhost:4302/results/review-times');
await adminPage.waitForSelector('[data-testid="review-times-summary"]', { timeout: 30000 });
check('the results menu has the review times entry', (await adminPage.getByRole('link', { name: /Vremena pregleda/ }).count()) >= 1);
const tbl = await adminPage.locator('[data-testid="review-times-table"]').innerText();
check('the table has PR-5 (interrupted) and PR-6 (in progress)', /PR-5/.test(tbl) && /prekinut/i.test(tbl) && /PR-6/.test(tbl), tbl.replace(/\s+/g, ' ').slice(0, 160));
check('the interrupted note is shown', (await adminPage.locator('[data-testid="review-times-interrupted"]').count()) === 1);
await adminPage.screenshot({ path: `${out}/admin-review-times.png`, fullPage: true });
const dl = adminPage.waitForEvent('download');
await adminPage.click('[data-testid="review-times-export"]');
const d = await dl;
check('CSV download works', /review-times-.*\.csv/.test(d.suggestedFilename()), d.suggestedFilename());
// English
await adminPage.evaluate(() => localStorage.setItem('lang', 'en'));

check('no page errors in the browser', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
console.log(`\n${okN} passed, ${badN} failed`);
await browser.close();
process.exit(badN ? 1 : 0);
