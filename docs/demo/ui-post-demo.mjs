// Browser check (Playwright, real local servers) of the post-demo changes: consent decline with confirmation, the participant's progress page,
// the admin timeline with the one "Experimental sessions" item that opens into its detailed course, and the NASA-TLX "scale saved" popup.
//   node ui-post-demo.mjs <screenshot-dir> [researchId]
// Uses throwaway participants qa03 / qa04 / qa05 (the admin API must run with MAIL_RELAY_URL pointing at the fake relay) and removes them.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { admin, psql, sleep, token, engineSecret, purgeParticipant } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');

const out = process.argv[2];
const RID = Number(process.argv[3] ?? 343);
fs.mkdirSync(out, { recursive: true });
let okN = 0, badN = 0;
const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, x); };
const post = async (url, body, headers = {}) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, json: j }; };
const guidOf = (pid) => psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = '${pid}'`);
const stepLink = (g, type) => psql(`SELECT l."Token" FROM "ProtocolStepLink" l JOIN "ResearchProtocolStep" s ON s."Id" = l."StepId" WHERE l."ParticipantGuid" = '${g}' AND s."StepType" = '${type}' AND s."ResearchId" = ${RID}`);

for (const p of ['qa03', 'qa04', 'qa05']) purgeParticipant(RID, p);
await fetch('http://localhost:4399/messages', { method: 'DELETE' });
await admin('POST', '/participants/import', { researchId: RID, participants: ['qa03', 'qa04', 'qa05'].map((p) => ({ participantId: p, email: `${p}@example.test`, language: 'sr', group: 'Demo' })), tasks: [] });
for (const p of ['qa03', 'qa04', 'qa05']) await admin('POST', `/protocol-progress/${RID}/participants/${p}/start`, {});
await sleep(2500);

const browser = await chromium.launch();
const errors = [];
const newPage = async (w = 1280, h = 900) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => { if (m.type() === 'error' && !/avatar|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  return pg;
};

// ---- consent: decline with confirmation -------------------------------------------------------------------------------------------------
const g3 = guidOf('qa03');
let page = await newPage();
await page.goto(`http://localhost:4306/link/${stepLink(g3, 'CONSENT')}`);
await page.waitForSelector('[data-testid="consent-decline"]', { timeout: 20000 });
const declineBtn = page.locator('[data-testid="consent-decline"]');
const agreeBtn = page.locator('button.btn-primary');
const colors = await Promise.all([declineBtn.evaluate((e) => getComputedStyle(e).backgroundColor), agreeBtn.evaluate((e) => getComputedStyle(e).backgroundColor)]);
check('decline button has its own (danger) colour', colors[0] !== colors[1], colors.join(' vs '));
await page.screenshot({ path: `${out}/consent-with-decline.png`, fullPage: true });
await declineBtn.click();
await page.waitForSelector('[data-testid="decline-dialog"]');
check('confirmation dialog opens (nothing recorded yet)', psql(`SELECT "ExcludedAt" IS NULL FROM "Participant" WHERE "Guid" = '${g3}'`) === 't');
await page.screenshot({ path: `${out}/consent-decline-confirm.png` });
await page.click('[data-testid="decline-cancel"]');
check('Cancel closes the dialog and records nothing', (await page.locator('[data-testid="decline-dialog"]').count()) === 0 && psql(`SELECT "ExcludedAt" IS NULL FROM "Participant" WHERE "Guid" = '${g3}'`) === 't');
await declineBtn.click();
await page.click('[data-testid="decline-confirm"]');
await page.waitForSelector('[data-testid="declined-card"]', { timeout: 15000 });
check('confirmed: thank-you screen', /Poštujemo/.test(await page.locator('[data-testid="declined-card"]').innerText()));
check('confirmed: participant excluded with the reason', psql(`SELECT "ExclusionReason" FROM "Participant" WHERE "Guid" = '${g3}'`) === 'CONSENT_DECLINED');
await page.screenshot({ path: `${out}/consent-declined.png` });
const adminPage = await newPage(1400, 950);
const researcher = { id: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
await adminPage.addInitScript(([t, r, id]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); sessionStorage.setItem('admin-selected-research', String(id)); }, [token, researcher, String(RID)]);
await adminPage.goto('http://localhost:4302/protocol-participants/qa03');
await adminPage.waitForSelector('.exclusion-block', { timeout: 20000 });
check('admin shows a readable decline reason', /Odbio\/la učešće/.test(await adminPage.locator('.exclusion-block').innerText()), (await adminPage.locator('.exclusion-block').innerText()).slice(0, 80));
await adminPage.screenshot({ path: `${out}/admin-declined.png` });

// ---- progress page of a participant who consented -----------------------------------------------------------------------------------------
const g4 = guidOf('qa04');
await post(`http://localhost:4316/api/link/${stepLink(g4, 'CONSENT')}/submit`, { accepted: true, lang: 'sr' });
await sleep(3500);
const ptoken = psql(`SELECT "Token" FROM "ParticipantPortalLink" WHERE "ParticipantGuid" = '${g4}'`);
page = await newPage(1100, 1000);
await page.goto(`http://localhost:4306/p/${ptoken}`);
await page.waitForSelector('[data-testid="portal-timeline"]', { timeout: 20000 });
let items = await page.locator('[data-testid^="portal-item-"]').count();
check('progress page lists the steps as a vertical timeline', items === 7, String(items));
const states = await page.locator('[data-testid^="portal-item-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-state')));
check('consent done, booking next, the rest locked', states.join(',') === 'DONE,AVAILABLE,LOCKED,LOCKED,LOCKED,LOCKED,LOCKED', states.join(','));
check('no "baseline" / "session 1/2" words on the page', !/baseline|Sesija 1|Sesija 2|Intro/i.test(await page.locator('body').innerText()));
await page.screenshot({ path: `${out}/portal-after-consent.png`, fullPage: true });
await page.locator('[data-testid^="portal-item-"]').nth(1).locator('button').click();
await page.waitForURL(/localhost:4309\/link\//, { timeout: 20000 });
check('clicking the available step opens its form (booking app)', /4309\/link\//.test(page.url()), page.url());

// book + move on: the three questionnaires and the experimental sessions become available together
const slot = psql(`SELECT bs."Id"||'|'||bs."StepId" FROM "BookingSlot" bs JOIN "ResearchProtocolStep" s ON s."Id" = bs."StepId" WHERE s."ResearchId" = ${RID} AND (s."Config"->>'afterReviewSession') IS NULL AND bs."BookedCount" < bs."Capacity" ORDER BY bs."SlotDate", bs."StartTime" LIMIT 1`).split('|');
psql(`INSERT INTO "BookingReservation" ("SlotId","StepId","ParticipantGuid","CancelToken") VALUES (${slot[0]}, ${slot[1]}, '${g4}', 'qa-cancel-${Date.now()}')`);
psql(`UPDATE "BookingSlot" SET "BookedCount" = "BookedCount" + 1 WHERE "Id" = ${slot[0]}`);
await post('http://localhost:4312/api/protocol-engine/advance', { participantGuid: g4 }, { 'X-Engine-Secret': engineSecret });
await page.goto(`http://localhost:4306/p/${ptoken}`);
await page.waitForSelector('[data-testid="portal-timeline"]');
const states2 = await page.locator('[data-testid^="portal-item-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-state')));
check('after booking: three questionnaires available, sessions in progress', states2.join(',') === 'DONE,DONE,AVAILABLE,AVAILABLE,AVAILABLE,IN_PROGRESS,LOCKED', states2.join(','));
const sessionsCard = page.locator('[data-state="IN_PROGRESS"]');
check('the sessions item has no button', (await sessionsCard.locator('button').count()) === 0);
await page.screenshot({ path: `${out}/portal-after-booking.png`, fullPage: true });
await page.locator('[data-testid^="portal-item-"]').nth(3).locator('button').click();
await page.waitForURL(/localhost:4300\/link\//, { timeout: 20000 });
check('a questionnaire opens its own app', /4300\/link\//.test(page.url()));
await page.setViewportSize({ width: 390, height: 800 });
await page.goto(`http://localhost:4306/p/${ptoken}`);
await page.waitForSelector('[data-testid="portal-timeline"]');
await page.screenshot({ path: `${out}/portal-phone.png`, fullPage: true });
check('phone width: no horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));

// ---- admin: the participant page with the one "Experimental sessions" item ----------------------------------------------------------------------
for (const t of ['DEMOGRAPHIC', 'REI40', 'BIGFIVE']) {
  const id = psql(`SELECT "Id" FROM "ResearchProtocolStep" WHERE "ResearchId" = ${RID} AND "StepType" = '${t}'`);
  await admin('POST', `/protocol-progress/${RID}/participants/qa04/steps/${id}/complete`, {});
}
await adminPage.goto('http://localhost:4302/protocol-participants/qa04');
await adminPage.waitForSelector('[data-testid="tl-sessions"]', { timeout: 20000 });
check('admin timeline: ONE experimental sessions item', (await adminPage.locator('[data-testid="tl-sessions"]').count()) === 1);
await adminPage.waitForSelector('[data-testid="lab-substeps"]');
const subKeys = await adminPage.locator('[data-testid="lab-substeps"] .sub-step').evaluateAll((els) => els.map((e) => e.getAttribute('data-key') + ':' + e.getAttribute('data-state')));
check('admin: detailed course is listed in order', subKeys.length === 16 && subKeys[0] === 'INTRO:ACTIVE', subKeys.join(' '));
check('admin: the "Open" button sits on the active part', (await adminPage.locator('[data-testid="lab-open"]').count()) === 1);
await adminPage.screenshot({ path: `${out}/admin-sessions-expanded.png`, fullPage: true });
await adminPage.click('[data-testid="tl-sessions-toggle"]');
check('admin: item collapses', (await adminPage.locator('[data-testid="lab-substeps"]').count()) === 0);
await adminPage.click('[data-testid="tl-sessions-toggle"]');
check('admin: item expands again', (await adminPage.locator('[data-testid="lab-substeps"]').count()) === 1);
await adminPage.click('[data-testid="lab-open"]', { modifiers: [] }).catch(() => {});
await sleep(1500);
await adminPage.reload();
await adminPage.waitForSelector('[data-testid="lab-substeps"]', { timeout: 20000 });
const keys2 = await adminPage.locator('[data-testid="lab-substeps"] .sub-step').evaluateAll((els) => els.map((e) => e.getAttribute('data-key') + ':' + e.getAttribute('data-state')));
check('admin: after "Open" the Intro is the active part and the session is opened', keys2[0] === 'INTRO:ACTIVE' && keys2.includes('OPEN:DONE'), keys2.slice(0, 4).join(' '));
await adminPage.screenshot({ path: `${out}/admin-sessions-opened.png`, fullPage: true });
// the portal button of the participant page
check('admin: progress-page controls on the participant page', (await adminPage.locator('[data-testid="portal-row"]').count()) === 1);

check('no console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
await browser.close();
for (const p of ['qa03', 'qa04', 'qa05']) purgeParticipant(RID, p);
console.log(`${okN} passed, ${badN} failed`);
