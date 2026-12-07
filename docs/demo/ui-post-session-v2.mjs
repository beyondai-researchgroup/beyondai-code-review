// Check of the post-session questionnaire, version 2 (protocol researches, 2026-12-02), against the real NASA-TLX app (4201 + 4000) and admin API.
//   node ui-post-session-v2.mjs <screenshot-dir> [protocolResearchId] [classicResearchId]
// Version 2 is asked for the review sessions (2 AI, 3 Report, 4 Hybrid) of a protocol research; a classic research keeps version 1 unchanged.
// Uses throwaway participants qa07 (protocol) and qa08 (classic); both are removed at the end.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { admin, psql, sleep, purgeParticipant } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');

const out = process.argv[2];
const PROTO = Number(process.argv[3] ?? 343);
const CLASSIC = Number(process.argv[4] ?? 90);
fs.mkdirSync(out, { recursive: true });
let okN = 0, badN = 0;
const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };

const setup = async (rid, pid, sessionIds) => {
  purgeParticipant(rid, pid);
  await admin('POST', '/participants/import', { researchId: rid, participants: [{ participantId: pid, email: `${pid}@example.test`, language: 'sr' }], tasks: [] });
  const g = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${rid} AND "ParticipantId" = '${pid}'`);
  const values = sessionIds.map((s, i) => `('${pid}','${g}',${rid},${s},${i + 1})`).join(',');
  psql(`INSERT INTO "ParticipantSession" ("ParticipantId","ParticipantGuid","ResearchId","SessionId","SequenceOrder") VALUES ${values}`);
  psql(`INSERT INTO "SurveyAccessToken" ("ParticipantId","Token","ParticipantGuid","SurveyType","ExpiresAt") VALUES ('${pid}','${pid}-cr-token','${g}','CODE_REVIEW', NOW() + INTERVAL '30 days')`);
  return g;
};
const handoff = (pid, g, sessionId, tok) => psql(`INSERT INTO "SurveyAccessToken" ("ParticipantId","Token","ParticipantGuid","SurveyType","ExpiresAt","StudySessionId") VALUES ('${pid}','${tok}','${g}','TLX_HANDOFF', NOW() + INTERVAL '2 hours', ${sessionId}) ON CONFLICT ("ParticipantGuid","SurveyType") DO UPDATE SET "Token" = EXCLUDED."Token", "StudySessionId" = EXCLUDED."StudySessionId", "ExpiresAt" = EXCLUDED."ExpiresAt"`);
const answersOf = (g, sessionId) => { const t = psql(`SELECT "Answers" FROM "PostSessionResponse" WHERE "ParticipantGuid" = '${g}' AND "SessionId" = ${sessionId}`); return t ? JSON.parse(t) : null; };

const gP = await setup(PROTO, 'qa07', [4, 3, 2]);
const gC = await setup(CLASSIC, 'qa08', [2]);

// ---- the API refuses malformed answers and accepts well-formed ones ---------------------------------------------------------------------
const post = async (pid, sessionId, answers) => { const r = await fetch('http://localhost:4000/api/db/post-session-response', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ participantId: pid, sessionId, language: 'sr', answers }) }); return r.status; };
const ok3 = { v: 2, q1: 4, q2: 3, q4_docs: 5, q4_prior: 2, q4_main: 'docs', q6: 4 }; // a Report session (3)
check('API: a valid version 2 answer for a Report session is accepted (201)', (await post('qa07', 3, ok3)) === 201);
check('API: Report session without the documentation rating is refused', (await post('qa07', 3, { ...ok3, q4_docs: undefined })) === 400);
check('API: Report session with an AI rating is refused (not asked there)', (await post('qa07', 3, { ...ok3, q4_ai: 3 })) === 400);
check('API: "AI assistant" cannot be the main source in a Report session', (await post('qa07', 3, { ...ok3, q4_main: 'ai' })) === 400);
check('API: "other" needs a text', (await post('qa07', 3, { ...ok3, q4_main: 'other' })) === 400);
check('API: "other" with a text is accepted', (await post('qa07', 3, { ...ok3, q4_main: 'other', q4_main_other: 'Iskustvo kolege' })) === 201);
check('API: a text without "other" is refused', (await post('qa07', 3, { ...ok3, q4_main_other: 'x' })) === 400);
check('API: version 2 is not valid for the Intro session', (await post('qa07', 1, ok3)) === 400);
check('API: a rating out of range is refused', (await post('qa07', 3, { ...ok3, q6: 6 })) === 400);
check('API: the classic answers (version 1) are still accepted', (await post('qa08', 2, { q1: 4, q2: 4, q3: 3, q4: 5, q5: null })) === 201);
check('API: and still need all four ratings', (await post('qa08', 2, { q1: 4, q2: 4, q3: 3, q5: null })) === 400);
psql(`DELETE FROM "PostSessionResponse" WHERE "ParticipantGuid" IN ('${gP}','${gC}')`);

// ---- browser ------------------------------------------------------------------------------------------------------------------------------
const browser = await chromium.launch();
const errors = [];
async function toPostSession(pid, g, sessionId, tok) {
  handoff(pid, g, sessionId, tok);
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 1100 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|404/i.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:4201/start?h=${tok}`);
  await page.waitForURL(/instructions|scales/, { timeout: 30000 });
  const skipTour = async () => { for (let i = 0; i < 6; i++) { const s = page.locator('.tour-btn--ghost', { hasText: /Preskoči|Skip/ }); if (await s.count()) { await s.first().click(); await sleep(300); } else break; } };
  await skipTour();
  if (/instructions/.test(page.url())) { await page.locator('.instructions-footer button').click(); await page.waitForURL(/scales/); await skipTour(); }
  const sliders = page.locator('input.tlx-slider');
  for (let i = 0, n = await sliders.count(); i < n; i++) await sliders.nth(i).evaluate((el) => { el.value = '40'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await skipTour();
  await page.locator('.scales-footer-next button').click();
  // A classic research also asks the 15 pairwise comparisons (the weighted scale) before it saves.
  for (let i = 0; i < 20 && /comparisons|scales/.test(page.url()); i++) {
    if (!/comparisons/.test(page.url())) { await sleep(500); continue; }
    const btn = page.locator('.pair-grid button').first();
    if (await btn.count()) { await btn.click(); await sleep(450); } else await sleep(300);
  }
  // A protocol research shows the "scale saved" popup first; a classic research goes on to the questionnaire by itself.
  await Promise.race([page.waitForSelector('[data-testid="saved-popup"]', { timeout: 30000 }), page.waitForURL(/post-session/, { timeout: 30000 })]);
  if (!/post-session/.test(page.url())) {
    await page.click('[data-testid="saved-ok"]');
    await page.waitForURL(/post-session/, { timeout: 15000 });
  }
  return { page, ctx };
}
const likert = async (page, testid, v) => page.locator(`[data-testid="${testid}"] .likert-btn`).nth(v - 1).click();

const sessionsToTest = [
  { id: 4, name: 'Hybrid', docs: true, ai: true },
  { id: 3, name: 'Report', docs: true, ai: false },
  { id: 2, name: 'AI', docs: false, ai: true },
];
for (const s of sessionsToTest) {
  const { page, ctx } = await toPostSession('qa07', gP, s.id, `qa07-h-${s.id}`);
  await page.waitForSelector('[data-testid="ps2-q1"]', { timeout: 15000 });
  const body = await page.locator('body').innerText();
  check(`${s.name}: the title is "Kratak follow-up"`, /Kratak follow-up/.test(body) && !/Još samo par pitanja/.test(body));
  check(`${s.name}: the environment question replaces "getting around"`, /okruženje u kojem ste sprovodili aktivnosti/.test(body) && !/da se snađete/.test(body));
  check(`${s.name}: no performance question and no free text`, !/sopstvenim učinkom/.test(body) && (await page.locator('#post-session-q5').count()) === 0);
  check(`${s.name}: documentation rating ${s.docs ? 'is' : 'is not'} asked`, (await page.locator('[data-testid="ps2-docs"]').count()) === (s.docs ? 1 : 0));
  check(`${s.name}: AI rating ${s.ai ? 'is' : 'is not'} asked`, (await page.locator('[data-testid="ps2-ai"]').count()) === (s.ai ? 1 : 0));
  check(`${s.name}: prior knowledge is always asked`, (await page.locator('[data-testid="ps2-prior"]').count()) === 1);
  const mainBtns = await page.locator('[data-testid="ps2-main"] .choice-btn').allInnerTexts();
  check(`${s.name}: "most influential" offers only what was available`, JSON.stringify(mainBtns.map((t) => t.trim())) === JSON.stringify([...(s.docs ? ['Dokumentacija'] : []), ...(s.ai ? ['AI asistent'] : []), 'Prethodno znanje i iskustvo', 'Drugo']), mainBtns.join(' | '));
  check(`${s.name}: the confidence question is asked`, /Koliko ste sigurni u tačnost Vaše odluke/.test(body));
  const submit = page.locator('.post-session-submit');
  check(`${s.name}: cannot submit an empty form`, await submit.isDisabled());
  if (s.id === 4) await page.screenshot({ path: `${out}/post-session-v2-hybrid.png`, fullPage: true });

  await likert(page, 'ps2-q1', 4); await likert(page, 'ps2-q2', 5);
  if (s.docs) await likert(page, 'ps2-docs', 5);
  if (s.ai) await likert(page, 'ps2-ai', 2);
  await likert(page, 'ps2-prior', 3); await likert(page, 'ps2-q6', 4);
  check(`${s.name}: still cannot submit without the "most influential" answer`, await submit.isDisabled());
  await page.locator('[data-testid="ps2-main"] .choice-btn', { hasText: 'Drugo' }).click();
  check(`${s.name}: "Drugo" needs a text`, await submit.isDisabled() && (await page.locator('[data-testid="ps2-main-other"]').count()) === 1);
  await page.fill('[data-testid="ps2-main-other"]', 'Mišljenje kolege');
  check(`${s.name}: complete form can be submitted`, await submit.isEnabled());
  // pick a real source for the stored answer (the last pick wins)
  const pickLabel = s.docs ? 'Dokumentacija' : 'AI asistent';
  await page.locator('[data-testid="ps2-main"] .choice-btn', { hasText: pickLabel }).first().click();
  check(`${s.name}: the free text disappears with another choice`, (await page.locator('[data-testid="ps2-main-other"]').count()) === 0 && await submit.isEnabled());
  await submit.click();
  await page.waitForSelector('.session-done-backdrop', { timeout: 30000 });
  const a = answersOf(gP, s.id);
  check(`${s.name}: stored as version 2 with the expected answers`, a && a.v === 2 && a.q1 === 4 && a.q2 === 5 && a.q4_prior === 3 && a.q6 === 4 && a.q4_main === (s.docs ? 'docs' : 'ai')
    && (s.docs ? a.q4_docs === 5 : a.q4_docs === undefined) && (s.ai ? a.q4_ai === 2 : a.q4_ai === undefined) && a.q4_main_other === undefined && a.q3 === undefined && a.q5 === undefined, JSON.stringify(a));
  check(`${s.name}: the session is finished only now`, psql(`SELECT "IsFinished" FROM "ParticipantSession" WHERE "ParticipantGuid" = '${gP}' AND "SessionId" = ${s.id}`) === 't');
  await ctx.close();
}

// ---- a classic research keeps version 1 ------------------------------------------------------------------------------------------------------
{
  const { page, ctx } = await toPostSession('qa08', gC, 2, 'qa08-h-2');
  await page.waitForSelector('.likert-question', { timeout: 15000 });
  await sleep(800);
  const body = await page.locator('body').innerText();
  check('classic research: version 1 is unchanged (title, performance question, free text)', /Još samo par pitanja/.test(body) && /sopstvenim učinkom/.test(body) && (await page.locator('#post-session-q5').count()) === 1 && (await page.locator('[data-testid="ps2-q1"]').count()) === 0);
  check('classic research: no decision question (protocol only)', (await page.locator('[data-testid="post-session-q6"]').count()) === 0);
  await page.screenshot({ path: `${out}/post-session-v1-classic.png`, fullPage: true });
  await ctx.close();
}

// ---- the admin shows version 2 answers --------------------------------------------------------------------------------------------------
const tlx = await admin('GET', `/results/tlx?researchId=${PROTO}&mode=raw&participantId=qa07`);
const rows = Array.isArray(tlx.json) ? tlx.json : [];
const mine = rows.find((r) => r.ParticipantId === 'qa07' || r.participantId === 'qa07');
check('admin: the raw TLX row carries the version 2 answers', !!mine && JSON.stringify(mine).includes('"v":2'), JSON.stringify(tlx.json)?.slice(0, 200));

check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
purgeParticipant(PROTO, 'qa07');
purgeParticipant(CLASSIC, 'qa08');
console.log(`\n${okN} passed, ${badN} failed`);
process.exit(badN ? 1 : 0);
