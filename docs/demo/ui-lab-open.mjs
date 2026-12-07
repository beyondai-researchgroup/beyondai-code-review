// Browser check (real local servers): the introduction, session 1 and the release are opened from the admin page, the participant keeps ONE link open
// and follows by itself; lab tutorial (documentation + AI mode + timer); decision draft survives the X. Throwaway participant tmp-e2e in research 355
// (cloned from ljuban01's timeline, never touches him). Usage: node ui-lab-open.mjs <screenshot-dir>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { admin, psql, sleep, token, purgeParticipant } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');

const out = process.argv[2] ?? 'shots';
fs.mkdirSync(out, { recursive: true });
const RID = 355, PID = 'tmp-e2e';
let okN = 0, badN = 0;
const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, x); };

purgeParticipant(RID, PID);
await admin('POST', '/participants/import', { researchId: RID, participants: [{ participantId: PID, firstName: 'Tmp', lastName: 'E2E', language: 'sr' }], tasks: [] });
const guid = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = '${PID}'`);
const src = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = 'ljuban01'`);
psql(`BEGIN; INSERT INTO "ParticipantProtocolStep" ("ParticipantGuid","StepId","Status","SentAt","CompletedAt","CompletedBy")
  SELECT '${guid}',"StepId","Status","SentAt","CompletedAt","CompletedBy" FROM "ParticipantProtocolStep" WHERE "ParticipantGuid" = '${src}';
  INSERT INTO "ParticipantSession" ("ParticipantId","ParticipantGuid","ResearchId","SessionId","SequenceOrder","PrConfigId")
  SELECT '${PID}','${guid}',"ResearchId","SessionId","SequenceOrder","PrConfigId" FROM "ParticipantSession" WHERE "ParticipantGuid" = '${src}'; COMMIT;`);
const tl = (await admin('GET', `/protocol-progress/${RID}/participants/${PID}`)).json;
const link = tl.lab.link.replace(/^https?:\/\/[^/]+/, 'http://localhost:4202');

const browser = await chromium.launch();
const errors = [];
const mk = async (w, h) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errors.push(e.message));
  return { ctx, pg };
};
const { ctx: pctx, pg: part } = await mk(1440, 900);
const { ctx: actx, pg: adm } = await mk(1400, 950);
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
await adm.addInitScript(([t, r, id]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, String(RID)]);

try {
  // ---- participant: one link, waiting for the researcher
  await part.goto(link);
  await part.waitForSelector('[data-testid="waiting-for-researcher"]', { timeout: 20000 });
  check('participant waits for the researcher (intro not opened)', true);
  await part.screenshot({ path: `${out}/1-participant-waiting.png` });

  // ---- admin: permanent link + three separate open buttons, no new tab
  await adm.goto(`http://localhost:4302/protocol-participants/${PID}`);
  await adm.waitForSelector('[data-testid="lab-link"]', { timeout: 20000 });
  check('admin shows the permanent participant link', (await adm.locator('[data-testid="lab-link"] input').inputValue()).includes('?link='));
  const openBtns = adm.locator('[data-testid="lab-open"]');
  check('exactly one open button at the start (the introduction)', (await openBtns.count()) === 1 && /uvodnu/i.test(await openBtns.first().innerText()), await openBtns.first().innerText());
  await adm.screenshot({ path: `${out}/2-admin-before-intro.png`, fullPage: true });
  await openBtns.first().click();
  await sleep(800);
  check('no new tab was opened by the click', actx.pages().length === 1);

  // ---- participant follows by itself: the lab tutorial
  await part.waitForSelector('.tour-tooltip', { timeout: 30000 });
  check('participant screen changed by itself (tutorial started)', true);
  const timer = part.locator('.study-timer-bar');
  await timer.waitFor({ timeout: 10000 });
  const tb = await part.locator('.study-timer-bar .timer-display').boundingBox();
  const fs1 = await part.locator('.timer-display__time').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  check('timer is large (>= 28px)', fs1 >= 28, fs1 + 'px');
  check('timer is centred', Math.abs(tb.x + tb.width / 2 - 720) < 30, `centre ${Math.round(tb.x + tb.width / 2)}`);
  check('timer has its caption', /preostalo vreme/i.test(await part.locator('.study-timer-bar').innerText()));
  await part.screenshot({ path: `${out}/3-tutorial-start.png` });

  const titles = [];
  for (let i = 0; i < 40; i++) {
    const title = await part.locator('.tour-title').innerText();
    titles.push(title);
    await part.screenshot({ path: `${out}/tour-${String(i).padStart(2, '0')}.png` });
    if (/postavite pitanje/i.test(title)) {
      await part.locator('.input-row textarea').fill('Koja je glavna izmena u ovom PR-u?');
      await part.keyboard.press('Enter');
      await part.waitForFunction(() => { const b = document.querySelector('.tour-btn--primary'); return b && !b.hasAttribute('disabled'); }, { timeout: 90000 });
    }
    if (await part.locator('vite-error-overlay').count()) {
      console.log('OVERLAY:', (await part.evaluate(() => document.querySelector('vite-error-overlay').shadowRoot.textContent)).replace(/\s+/g, ' ').slice(0, 900));
      break;
    }
    if (await part.locator('.tour-actions').count() === 0) break; // the decision form step hides the navigation
    await part.locator('.tour-btn--primary').click();
    await sleep(900);
  }
  console.log('tour steps:', titles.join(' | '));
  check('tour explains the timer', titles.includes('Tajmer'));
  check('tour shows the documentation', titles.includes('Dokumentacija'));
  check('tour switches to AI mode', titles.includes('Prelazimo na AI mode'));
  check('tour no longer talks about Wiki Mode', !titles.some((t) => /Wiki/.test(t)));
  check('Intro in Hybrid mode wrote no section engagement', psql(`SELECT COUNT(*) FROM "HybridSectionEngagement" WHERE "ParticipantGuid" = '${guid}'`) === '0');

  // the decision form of the introduction cannot be closed (unchanged), finish it by SQL like the NASA-TLX hand-off would
  psql(`UPDATE "ParticipantSession" SET "IsFinished" = TRUE, "FinishedAt" = NOW() WHERE "ParticipantGuid" = '${guid}' AND "SessionId" = 1`);

  // ---- session 1 on the SAME link
  await part.goto(link);
  await part.waitForSelector('[data-testid="waiting-for-researcher"]', { timeout: 20000 });
  check('after the introduction the same link waits for session 1', true);
  await adm.reload();
  await adm.waitForSelector('[data-testid="lab-open"]', { timeout: 20000 });
  check('the next open button is Session 1', /Sesiju 1/.test(await adm.locator('[data-testid="lab-open"]').first().innerText()), await adm.locator('[data-testid="lab-open"]').first().innerText());
  await adm.locator('[data-testid="lab-open"]').first().click();
  const eegErr = adm.locator('.field-error');
  await sleep(1200);
  if (await eegErr.count()) console.log('admin message:', await eegErr.first().innerText());
  await part.waitForSelector('.baseline-card, [data-testid="baseline"], app-baseline', { timeout: 30000 }).catch(() => {});
  await part.screenshot({ path: `${out}/4-participant-baseline.png` });
  psql(`UPDATE "ParticipantSession" SET "BaselineStartedAt" = NOW() - interval '6 minutes', "BaselineDoneAt" = NOW() WHERE "ParticipantGuid" = '${guid}' AND "SessionId" = 3`);
  await part.goto(link);
  await part.waitForSelector('[data-testid="waiting-for-release"]', { timeout: 20000 });
  check('after the setup the participant waits for the release', true);
  await adm.reload();
  await adm.waitForSelector('[data-testid="lab-release"]', { timeout: 20000 });
  await adm.locator('[data-testid="lab-release"]').click();
  await part.waitForSelector('.workspace-body', { timeout: 30000 });
  check('the review appeared on its own after the release', true);
  await part.screenshot({ path: `${out}/5-review.png` });

  // ---- decision draft survives the X
  await part.locator('.finish-btn').click();
  await part.waitForSelector('.modal-dialog');
  await part.locator('#review-comment').fill('Ovo je moj komentar koji ne sme da nestane');
  await part.locator('.modal-close').click();
  await part.waitForSelector('.modal-dialog', { state: 'detached' });
  check('X closed the form', true);
  await part.locator('.finish-btn').click();
  await part.waitForSelector('.modal-dialog');
  check('the typed text is still there after X', (await part.locator('#review-comment').inputValue()) === 'Ovo je moj komentar koji ne sme da nestane');
  await part.keyboard.press('Escape');
  await part.waitForSelector('.modal-dialog', { state: 'detached' });
  await part.locator('.finish-btn').click();
  await part.waitForSelector('.modal-dialog');
  check('and after Escape', (await part.locator('#review-comment').inputValue()).length > 10);
  await part.screenshot({ path: `${out}/6-decision-draft.png` });
} finally {
  await browser.close();
  purgeParticipant(RID, PID);
}
const bad = errors.filter((e) => !/Failed to load resource|avatar/i.test(e));
check('no page errors', bad.length === 0, bad.slice(0, 3).join(' | '));
console.log(`${okN} passed, ${badN} failed`);
process.exit(badN ? 1 : 0);
