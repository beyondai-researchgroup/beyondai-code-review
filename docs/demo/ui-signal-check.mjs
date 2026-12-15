// Signal check screen in a real browser (participant side). Session 2 of the demo participant is opened, a fake recorder feeds the live hub,
// the page must show two head diagrams, follow the signal, refuse to go on without a device and then lead to the instrument setup (4:30).
// Env: FE (default http://localhost:4202), ADMIN_WS, PSQL_DB. Usage: node ui-signal-check.mjs <researchId> <participantId> <outDir>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { psql, sleep } from './dry-run-helpers.mjs';

const ADMIN_REPO = 'C:/Users/Andrej/Documents/admin-dashboard-andrejkatin';
const WebSocket = createRequire(`${ADMIN_REPO}/package.json`)('ws');
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const env = Object.fromEntries(fs.readFileSync(`${ADMIN_REPO}/.env.local`, 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const FE = process.env.FE ?? 'http://localhost:4202';
const ADMIN_WS = process.env.ADMIN_WS ?? 'ws://127.0.0.1:4312';
const [rid, pid, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { (cond ? ok++ : bad++); console.log(cond ? 'PASS' : 'FAIL', name, cond ? '' : extra); };

const CH = ['AF3', 'T7', 'Pz', 'T8', 'AF4'];
function recorder() {
  const api = { contact: [4, 4, 4, 4, 4], eq: [4, 4, 4, 4, 4], live: true };
  api.connect = () => {
  const ws = new WebSocket(`${ADMIN_WS}/api/admin/eeg-live/ingest`, { headers: { 'x-eeg-live-secret': env.EEG_LIVE_SECRET } });
  const tick = () => {
    if (ws.readyState !== 1) return;
    ws.send(JSON.stringify({ type: 'status', recording: false, participantId: '', phase: '', headset: 'INSIGHT-TEST', simulated: false }));
    if (!api.live) return;
    ws.send(JSON.stringify({ type: 'dev', dev: [0, 0, [...api.contact, 80], 90] }));
    ws.send(JSON.stringify({ type: 'eq', cols: ['BATTERY_PERCENT', 'OVERALL', 'SAMPLE_RATE_QUALITY', ...CH], eq: [90, 70, 4, ...api.eq] }));
  };
  ws.on('open', () => { tick(); api.timer = setInterval(tick, 400); });
  ws.on('message', (d) => { try { const m = JSON.parse(d.toString()); if (m.type === 'control') api.live = m.live !== false; } catch { /* ignore */ } });
  api.close = () => { clearInterval(api.timer); ws.close(); };
  };
  api.connect();
  return api;
}

const tok = psql(`SELECT t."Token" FROM "SurveyAccessToken" t JOIN "Participant" p ON p."Guid" = t."ParticipantGuid" WHERE t."SurveyType"='CODE_REVIEW' AND p."ParticipantId"='${pid}' AND p."ResearchId"=${rid}`);
const where = (ord) => `"ParticipantId"='${pid}' AND "ResearchId"=${rid} AND "SequenceOrder"=${ord}`;
const reset = () => psql(`UPDATE "ParticipantSession" SET "OpenedAt"=NULL,"OpenedBy"=NULL,"SignalCheckDoneAt"=NULL,"BaselineStartedAt"=NULL,"BaselineDoneAt"=NULL,"ReviewReleasedAt"=NULL,"IsFinished"=FALSE,"FinishedAt"=NULL WHERE "ParticipantId"='${pid}' AND "ResearchId"=${rid}`);
reset();
psql(`UPDATE "ParticipantSession" SET "IsFinished"=TRUE,"FinishedAt"=NOW() WHERE ${where(0)}`);
psql(`UPDATE "ParticipantSession" SET "IsFinished"=TRUE,"FinishedAt"=NOW(),"BaselineDoneAt"=NOW() WHERE ${where(1)}`);
psql(`UPDATE "ParticipantSession" SET "OpenedAt"=NOW() WHERE ${where(2)}`);

const rec = recorder();
await sleep(2500);
const browser = await chromium.launch();
const errors = [];
for (const theme of ['dark', 'light']) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript((t) => { localStorage.setItem('theme-v2', t); }, theme);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  const level = (card, name) => page.locator(`[data-testid=signal-${card}] svg g:has(text:text-is("${name}")) circle`).getAttribute('data-level');

  psql(`UPDATE "ParticipantSession" SET "SignalCheckDoneAt"=NULL WHERE ${where(2)}`);
  await page.goto(`${FE}/?link=${tok}`);
  // The fitting guide comes first; its button moves on to the signal check.
  await page.waitForSelector('[data-testid=device-fit]', { timeout: 30000 });
  check(`${theme}: the fitting guide comes before the signal check`, (await page.locator('[data-testid=signal-check]').count()) === 0);
  await page.click('[data-testid=device-fit-continue]');
  await page.waitForSelector('[data-testid=signal-check]', { timeout: 30000 });
  check(`${theme}: the signal check page is shown`, true);
  check(`${theme}: two cards`, (await page.locator('.signal-card').count()) === 2);
  await sleep(2500);
  check(`${theme}: contact diagram: all five good`, (await Promise.all(CH.map((c) => level('contact', c)))).every((l) => l === 'good'));
  check(`${theme}: eeg quality diagram: all five good`, (await Promise.all(CH.map((c) => level('eeg', c)))).every((l) => l === 'good'));
  check(`${theme}: each electrode also has a word`, (await page.locator('.signal-list__word').allInnerTexts()).filter((t) => /dobro/i.test(t)).length === 10);
  const text = (await page.locator('[data-testid=signal-check]').innerText()).replace(/\s+/g, ' ');
  check(`${theme}: no coefficients or waves on the page`, !/engagement|theta|alpha|beta|gamma|cognitive/i.test(text), text);
  await page.screenshot({ path: `${out}/${theme}-1-good.png` });

  rec.contact = [4, 1, 4, 4, 0];
  rec.eq = [3, 4, 2, 4, 4];
  await sleep(4500);
  const t7 = await level('contact', 'T7');
  const af4 = await level('contact', 'AF4');
  check(`${theme}: contact changes follow the device`, ['fair', 'poor'].includes(t7) && af4 === 'poor', `${t7} ${af4}`);
  check(`${theme}: eeg quality shows its own values`, ['fair', 'poor'].includes(await level('eeg', 'Pz')), String(await level('eeg', 'Pz')));
  await page.screenshot({ path: `${out}/${theme}-2-mixed.png` });
  rec.contact = [4, 4, 4, 4, 4];
  rec.eq = [4, 4, 4, 4, 4];

  // the device disappears
  rec.close();
  await sleep(3500);
  check(`${theme}: no device: the page says so`, (await page.locator('[data-testid=signal-no-device]').count()) === 1);
  await page.screenshot({ path: `${out}/${theme}-3-no-device.png` });
  await page.click('[data-testid=signal-continue]');
  await sleep(1500);
  check(`${theme}: Continue without a device does not leave the page`, (await page.locator('[data-testid=signal-check]').count()) === 1);
  rec.connect();
  await sleep(3500);

  // the researcher presses Continue: the instrument setup follows
  await page.click('[data-testid=signal-continue]');
  await page.waitForSelector('[data-testid=baseline-begin]', { timeout: 20000 });
  const intro = (await page.locator('[data-testid=baseline]').innerText()).replace(/\s+/g, ' ');
  check(`${theme}: after Continue the instrument setup starts, 4:30 in total`, /4:30/.test(intro), intro.slice(0, 200));
  await page.screenshot({ path: `${out}/${theme}-4-baseline.png` });
  await ctx.close();
}
rec.close();
reset();
check('no console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
await browser.close();
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
