// "EEG uživo" page (2026-12): engagement / cognitive load against the participant's own baseline, and the participant's last activity.
// A fake recorder feeds the live hub of the admin API; the page is the Angular dev server. Env: ADMIN_API, ADMIN_WS, ADMIN_FE (default 4302).
// Usage: node ui-eeg-live-traffic.mjs <outDir>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { token, engineSecret, sleep } from './dry-run-helpers.mjs';

const ADMIN_REPO = 'C:/Users/Andrej/Documents/admin-dashboard-andrejkatin';
const WebSocket = createRequire(`${ADMIN_REPO}/package.json`)('ws');
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const env = Object.fromEntries(fs.readFileSync(`${ADMIN_REPO}/.env.local`, 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const API = process.env.ADMIN_API ?? 'http://localhost:4312';
const WS = process.env.ADMIN_WS ?? 'ws://127.0.0.1:4312';
const FE = process.env.ADMIN_FE ?? 'http://localhost:4302';
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { (cond ? ok++ : bad++); console.log(cond ? 'PASS' : 'FAIL', name, cond ? '' : extra); };

// One pow frame: 5 electrodes (AF3, T7, Pz, T8, AF4) x (theta, alpha, betaL, betaH, gamma). load = theta/alpha, engagement = beta/(theta+alpha).
const frame = ([theta, alpha, beta]) => Array.from({ length: 5 }, () => [theta, alpha, beta / 2, beta / 2, 0.5]).flat();
const calm = () => (Math.floor(Date.now() / 2000) % 2 ? [11, 10, 11] : [9, 10, 9]); // moves a little, so the baseline has a spread
let values = calm;
let phase = '';
let ticks = 0;
const ws = new WebSocket(`${WS}/api/admin/eeg-live/ingest`, { headers: { 'x-eeg-live-secret': env.EEG_LIVE_SECRET } });
ws.on('open', () => {
  setInterval(() => {
    if (ws.readyState !== 1) return;
    ws.send(JSON.stringify({ type: 'status', recording: true, participantId: 'p-traffic', phase, headset: 'INSIGHT-TEST', simulated: false }));
    if (ticks++ % 8 === 0) {
      ws.send(JSON.stringify({ type: 'eq', cols: ['BATTERY_PERCENT', 'OVERALL', 'AF3', 'T7', 'Pz', 'T8', 'AF4'], eq: [90, 100, 4, 4, 4, 4, 4] }));
    }
    ws.send(JSON.stringify({ type: 'pow', t: Date.now(), pow: frame(typeof values === 'function' ? values() : values) }));
  }, 125);
});
await sleep(1500);

const browser = await chromium.launch();
const errors = [];
const researcher = { id: 1, email: 'researcher@example.com', firstName: 'Test', lastName: 'Researcher', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
const pages = [];
for (const [lang, theme] of [['sr', 'dark'], ['en', 'light']]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|avatar/i.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(([t, r, l, th]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); localStorage.setItem('admin-lang', l); localStorage.setItem('admin-theme', th); }, [token, researcher, lang, theme]);
  await page.goto(`${FE}/eeg-live`);
  await page.waitForSelector('[data-testid=index-tiles]', { timeout: 60000 });
  pages.push({ lang, theme, page });
}
const levels = (page) => Promise.all(['engagement', 'cognitiveLoad'].map((k) => page.locator(`[data-testid=tile-${k}]`).getAttribute('data-level')));
const words = async (page) => (await page.locator('.tile__word').allInnerTexts()).map((t) => t.trim()).join(' | ');
const shoot = async (name) => { for (const { lang, theme, page } of pages) await page.screenshot({ path: `${out}/${lang}-${theme}-${name}.png` }); };

await sleep(2000);
for (const { lang, page } of pages) {
  check(`${lang}: two tiles, no level before a baseline`, (await page.locator('.tile').count()) === 2 && (await levels(page)).join() === 'unknown,unknown', (await levels(page)).join());
  check(`${lang}: they say the baseline is awaited`, (lang === 'sr' ? /čeka se baseline/ : /waiting for the baseline/).test(await words(page)), await words(page));
}
await shoot('1-waiting');
phase = 'BASELINE_EYES_OPEN_START';
await sleep(8000);
for (const { lang, page } of pages) check(`${lang}: measuring the baseline`, (lang === 'sr' ? /meri se baseline/ : /measuring the baseline/).test(await words(page)), await words(page));
console.log('baseline running (about a minute)...');
await sleep(48_000);
phase = 'BASELINE_EYES_OPEN_END';
values = [10, 10, 10];
console.log('same values as the baseline (45 s)...');
await sleep(45_000);
for (const { lang, page } of pages) {
  check(`${lang}: baseline-like values read "around"`, (await levels(page)).join() === 'around,around', (await levels(page)).join() + ' ' + await words(page));
  const line = await page.locator('[data-testid=tile-cognitiveLoad] .tile__limits').innerText();
  check(`${lang}: baseline median and band are shown`, /baseline 1[.,]0/.test(line), line);
}
await shoot('2-around');
values = [20, 10, 60];
console.log('higher values (42 s)...');
await sleep(42_000);
for (const { lang, page } of pages) {
  check(`${lang}: higher values read "above" for both`, (await levels(page)).join() === 'above,above', (await levels(page)).join());
  check(`${lang}: the words say so`, (lang === 'sr' ? /iznad baseline-a \| iznad baseline-a/ : /above baseline \| above baseline/).test(await words(page)), await words(page));
  check(`${lang}: the method is stated on the page`, /0[.,]5 SD/.test(await page.locator('[data-testid=index-method]').innerText()));
}
await shoot('3-above');
values = [5, 10, 2];
console.log('lower values (42 s)...');
await sleep(42_000);
for (const { lang, page } of pages) check(`${lang}: lower values read "below" for both`, (await levels(page)).join() === 'below,below', (await levels(page)).join());
await shoot('4-below');

for (const { lang, theme, page } of pages) {
  const none = (await page.locator('[data-testid=last-activity]').innerText()).replace(/\s+/g, ' ');
  if (lang === 'sr') check(`${lang}: before any activity the line says so`, /snimanje/i.test(none), none);
  const post = (body) => fetch(`${API}/api/protocol-engine/live-activity`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Engine-Secret': engineSecret }, body: JSON.stringify(body) });
  await post({ participantId: 'p-traffic', kind: 'FILE', detail: 'src/Wallet/Locking.cs' });
  await page.waitForFunction(() => /Locking\.cs/.test(document.querySelector('[data-testid=last-activity]')?.textContent ?? ''), null, { timeout: 8000 });
  let line = (await page.locator('[data-testid=last-activity]').innerText()).replace(/\s+/g, ' ');
  check(`${lang}: the last activity and its file are shown`, /Locking\.cs/.test(line) && (lang === 'sr' ? /Kod/ : /Code/).test(line), line);
  await post({ participantId: 'p-traffic', kind: 'CHAT_WRITING' });
  await page.waitForFunction(() => /AI chat/.test(document.querySelector('[data-testid=last-activity]')?.textContent ?? ''), null, { timeout: 8000 });
  line = (await page.locator('[data-testid=last-activity]').innerText()).replace(/\s+/g, ' ');
  check(`${lang}: a newer activity replaces it`, /AI chat/.test(line) && !/Locking/.test(line), line);
  check(`${lang}: the age is shown`, /(pre|ago)/.test(line), line);
  await page.screenshot({ path: `${out}/${lang}-${theme}-5-activity.png` });
}
ws.close();
check('no console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
await browser.close();
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
