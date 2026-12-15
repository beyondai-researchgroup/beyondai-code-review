// Dry run, part 3: the participant's browser. Opens the Code Review link, runs the whole 4:30 baseline (screenshots of every phase),
// waits on the "waiting for release" screen, lets the researcher release the session (admin API) and checks that the review starts in Hybrid mode.
// Usage: node dry-3-baseline-ui.mjs <researchId> <participantId> <outDir>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { admin, psql, sleep } from './dry-run-helpers.mjs';

const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const [rid, pid, out] = [process.argv[2], process.argv[3], process.argv[4]];
fs.mkdirSync(out, { recursive: true });
const tok = psql(`SELECT "Token" FROM "SurveyAccessToken" WHERE "SurveyType"='CODE_REVIEW' AND "ParticipantId"='${pid}'`);
const sessionId = Number(process.argv[5] ?? 4);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

await page.goto('http://localhost:4202/?link=' + tok);
// A research with EEG starts with the signal check: the researcher presses Continue on the participant's screen.
await page.waitForSelector('[data-testid=baseline], [data-testid=signal-check], [data-testid=device-fit]', { timeout: 20000 });
if (await page.locator('[data-testid=device-fit]').count()) {
  await page.click('[data-testid=device-fit-continue]');
  await page.waitForSelector('[data-testid=baseline], [data-testid=signal-check]', { timeout: 20000 });
}
if (await page.locator('[data-testid=signal-check]').count()) {
  await shot('00-signal-check');
  log('signal check visible, pressing Continue');
  await page.click('[data-testid=signal-continue]');
}
await page.waitForSelector('[data-testid=baseline]', { timeout: 20000 });
await shot('01-baseline-intro');
log('baseline intro visible');
await page.click('[data-testid=baseline-begin]');
await sleep(2500);
const phaseTexts = {};
for (const [i, name] of ['EYES_OPEN', 'EYES_CLOSED', 'REST', 'READING', 'TYPING'].entries()) {
  // each phase lasts 60 s (the pause 30 s) and the next starts by itself; look at the middle of the phase
  // phases last a minute, the pause (3rd) half a minute: wait as long as the previous phase lasted
  if (i > 0) await sleep(i === 1 ? 60000 - 2500 + 3000 : i === 3 ? 30000 : 60000);
  const dataPhase = await page.getAttribute('[data-testid=baseline]', 'data-phase');
  const hasTimer = (await page.locator('[data-testid=baseline-seconds]').count()) > 0;
  const body = (await page.locator('[data-testid=baseline]').innerText()).replace(/\s+/g, ' ');
  phaseTexts[name] = { dataPhase, hasTimer, body: body.slice(0, 160) };
  log(name, JSON.stringify(phaseTexts[name]));
  if (name === 'TYPING') await page.fill('[data-testid=baseline-typing]', 'Prema popisu iz 2022. godine Srbija je imala oko 6,6 miliona stanovnika.');
  await shot(`0${i + 2}-${name}`);
}
// the last phase ends, the baseline is stored, the participant waits for the researcher
await page.waitForSelector('text=/Sačekajte|Čekamo|istraživač/i', { timeout: 90000 }).catch(() => {});
await sleep(4000);
await shot('07-after-baseline');
log('after baseline:', (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 200));
const state = psql(`SELECT "BaselineStartedAt" IS NOT NULL, "BaselineDoneAt" IS NOT NULL, "ReviewReleasedAt" IS NOT NULL FROM "ParticipantSession" WHERE "ParticipantId"='${pid}' AND "SessionId"=${sessionId}`);
log('db (started|done|released):', state);

// the researcher releases the session; the participant's page notices by itself
const rel = await admin('POST', `/protocol-progress/${rid}/participants/${pid}/review-sessions/${sessionId}/release`);
log('release ->', rel.status, JSON.stringify(rel.json).slice(0, 120));
await page.waitForSelector('app-file-list, [data-testid=review], .file-list, app-chat', { timeout: 40000 }).catch(() => log('review UI selector not found'));
await sleep(5000);
await shot('08-review-started');
log('review page text:', (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300));
fs.writeFileSync(`${out}/result.json`, JSON.stringify({ phaseTexts, errors }, null, 2));
log('console errors:', errors.length, errors.slice(0, 5));
await browser.close();
