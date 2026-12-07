// Browser check of the NASA-TLX end: the "scale saved" popup replaces the inline message; after the Intro of a protocol research the participant goes
// straight back to the review app (no post-session questionnaire), after any other session the questionnaire follows.
//   node ui-tlx-popup.mjs <screenshot-dir> [researchId]      (needs the NASA-TLX app on 4201/4000; uses a throwaway participant qa06)
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { admin, psql, sleep, purgeParticipant } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');

const out = process.argv[2];
const RID = Number(process.argv[3] ?? 343);
fs.mkdirSync(out, { recursive: true });
let okN = 0, badN = 0;
const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, x); };

purgeParticipant(RID, 'qa06');
await admin('POST', '/participants/import', { researchId: RID, participants: [{ participantId: 'qa06', email: 'qa06@example.test', language: 'sr', group: 'Demo' }], tasks: [] });
const g = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = 'qa06'`);
// the protocol's sessions for this participant (Intro = 0, session 1 Hybrid = 1, session 2 AI = 2) and a personal Code Review link
psql(`INSERT INTO "ParticipantSession" ("ParticipantId","ParticipantGuid","ResearchId","SessionId","SequenceOrder") VALUES ('qa06','${g}',${RID},1,0),('qa06','${g}',${RID},4,1),('qa06','${g}',${RID},2,2)`);
psql(`INSERT INTO "SurveyAccessToken" ("ParticipantId","Token","ParticipantGuid","SurveyType","ExpiresAt") VALUES ('qa06','qa06-cr-token','${g}','CODE_REVIEW', NOW() + INTERVAL '30 days')`);
const handoff = (sessionId, tok) => psql(`INSERT INTO "SurveyAccessToken" ("ParticipantId","Token","ParticipantGuid","SurveyType","ExpiresAt","StudySessionId") VALUES ('qa06','${tok}','${g}','TLX_HANDOFF', NOW() + INTERVAL '2 hours', ${sessionId}) ON CONFLICT ("ParticipantGuid","SurveyType") DO UPDATE SET "Token" = EXCLUDED."Token", "StudySessionId" = EXCLUDED."StudySessionId", "ExpiresAt" = EXCLUDED."ExpiresAt"`);

const browser = await chromium.launch();
const errors = [];
async function runScale(tok, shotName) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 950 } });
  const page = await ctx.newPage();
  const urls = [];
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) urls.push(f.url()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|404/i.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:4201/start?h=${tok}`);
  await page.waitForURL(/instructions|scales/, { timeout: 30000 });
  const skipTour = async () => { for (let i = 0; i < 6; i++) { const s = page.locator('.tour-btn--ghost', { hasText: /Preskoči|Skip/ }); if (await s.count()) { await s.first().click(); await sleep(300); } else break; } };
  await skipTour();
  if (/instructions/.test(page.url())) { await page.locator('.instructions-footer button').click(); await page.waitForURL(/scales/); await skipTour(); }
  const sliders = page.locator('input.tlx-slider');
  const n = await sliders.count();
  for (let i = 0; i < n; i++) {
    await sliders.nth(i).evaluate((el) => { el.value = '40'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  }
  await skipTour();
  await page.locator('.scales-footer-next button').click();
  await page.waitForSelector('[data-testid="saved-popup"]', { timeout: 30000 });
  await page.screenshot({ path: `${out}/${shotName}.png` });
  return { page, ctx, urls };
}

// ---- Intro (session 1 of the Sessions table, protocol research) ----------------------------------------------------------------------
handoff(1, 'qa06-h-intro');
let r = await runScale('qa06-h-intro', 'tlx-saved-popup-intro');
check('popup shown instead of an inline message', (await r.page.locator('.save-banner--saved').count()) === 0 && (await r.page.locator('[data-testid="saved-popup"]').count()) === 1);
check('no comparisons page (shortened scale)', !r.urls.some((u) => /comparisons/.test(u)), r.urls.map((u) => new URL(u).pathname).join(' > '));
const text = await r.page.locator('[data-testid="saved-popup"]').innerText();
check('Intro popup says the participant returns to the review app', /Skala je sačuvana/.test(text) && /aplikaciju za pregled koda/.test(text), text.replace(/\n/g, ' / '));
check('Intro finished only after confirming', psql(`SELECT "IsFinished" FROM "ParticipantSession" WHERE "ParticipantGuid" = '${g}' AND "SequenceOrder" = 0`) === 'f');
await r.page.click('[data-testid="saved-ok"]');
await r.page.waitForURL(/localhost:4202/, { timeout: 30000 });
await sleep(2500); // the review app resolves the personal link and then tidies the address bar
check('Intro: back in the review app, never on the post-session page', /localhost:4202/.test(r.page.url()) && !r.urls.some((u) => /post-session/.test(u)), r.page.url());
check('the review app accepted the personal link (waits for the researcher to open the next session)', /Sačekajte istraživača/.test(await r.page.locator('body').innerText()), (await r.page.locator('body').innerText()).slice(0, 120).replace(/\n/g, ' '));
check('Intro session finished', psql(`SELECT "IsFinished" FROM "ParticipantSession" WHERE "ParticipantGuid" = '${g}' AND "SequenceOrder" = 0`) === 't');
await r.ctx.close();

// ---- Session 1 (Hybrid = 4): the questionnaire follows -----------------------------------------------------------------------------------
handoff(4, 'qa06-h-s1');
r = await runScale('qa06-h-s1', 'tlx-saved-popup-session');
const text2 = await r.page.locator('[data-testid="saved-popup"]').innerText();
check('session popup announces the short questionnaire', /upitnik o ovoj sesiji/.test(text2), text2.replace(/\n/g, ' / '));
await r.page.click('[data-testid="saved-ok"]');
await r.page.waitForURL(/post-session/, { timeout: 15000 });
check('session: continues to the post-session questionnaire', /post-session/.test(r.page.url()));
check('session 1 not finished before the questionnaire', psql(`SELECT "IsFinished" FROM "ParticipantSession" WHERE "ParticipantGuid" = '${g}' AND "SequenceOrder" = 1`) === 'f');
await r.ctx.close();

check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
purgeParticipant(RID, 'qa06');
console.log(`${okN} passed, ${badN} failed`);
