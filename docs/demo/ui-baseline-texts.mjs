// The reading and typing texts of the instrument setup: different in the first and the second laboratory session (same topic), no subtitle above the typing text.
// Server answers are simulated (no database is touched). Env: FE (default http://localhost:4202).
import { createRequire } from 'node:module';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const FE = process.env.FE ?? 'http://localhost:4202';
let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { (cond ? ok++ : bad++); console.log(cond ? 'PASS' : 'FAIL', name, cond ? '' : extra); };
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
const ORDER = ['EYES_CLOSED', 'EYES_OPEN', 'REST', 'READING', 'TYPING'];
const browser = await chromium.launch();
const errors = [];
const seen = {};

for (const [variant, lang] of [[1, 'sr'], [2, 'sr'], [2, 'en'], [1, 'en']]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(([l]) => { localStorage.setItem('lang', l); }, [lang]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const phases = [];
  const status = () => ({ participantId: 'p99', sessionId: variant === 1 ? 3 : 4, sessionName: 'x', order: ORDER, durationSeconds: 1, durations: { EYES_CLOSED: 1, EYES_OPEN: 1, REST: 1, READING: 2, TYPING: 2 }, textVariant: variant,
    done: phases.length === 5 && phases.every((p) => p.endedAt), phases, eeg: { required: false, connected: true } });
  await page.route('**/api/study/link-login', (r) => json(r, { participantId: 'p99', language: lang, sessionId: variant === 1 ? 3 : 4, sessionName: 'x', labSession: true, labBaselineEnabled: true, baselinePending: true, showBranding: false, allFinished: false }));
  await page.route('**/api/study/baseline/status', (r) => json(r, status()));
  await page.route('**/api/study/baseline/phase', async (r) => {
    const b = JSON.parse(r.request().postData() ?? '{}');
    if (b.action === 'start') phases.push({ phase: b.phase, startedAt: new Date().toISOString(), endedAt: null, typedChars: null });
    else { const p = phases.find((x) => x.phase === b.phase); if (p) { p.endedAt = new Date().toISOString(); p.typedChars = b.typedChars ?? null; } }
    json(r, status());
  });
  await page.route('**/api/study/baseline/complete', (r) => json(r, status()));
  await page.goto(`${FE}/?link=tok`);
  await page.waitForSelector('[data-testid=baseline]', { timeout: 30000 });
  const tag = `variant ${variant} ${lang}`;
  const got = {};
  for (let i = 0; i < 80 && !(got.READING && got.TYPING); i++) {
    for (const id of ['baseline-begin', 'baseline-continue', 'baseline-start']) {
      const b = page.locator(`[data-testid=${id}]`);
      if (await b.count() && await b.first().isEnabled()) await b.first().click().catch(() => {});
    }
    if (await page.locator('[data-testid=baseline-reading]').count()) got.READING ??= (await page.locator('[data-testid=baseline-reading]').innerText()).trim();
    if (await page.locator('[data-testid=baseline-typing-source]').count()) {
      got.TYPING ??= (await page.locator('[data-testid=baseline-typing-source]').innerText()).trim();
      got.labels = await page.locator('.passage-label').allInnerTexts();
      got.shot ??= await page.screenshot({ path: `${process.argv[2] ?? '.'}/baseline-typing-v${variant}-${lang}.png` }).then(() => true);
    }
    await page.waitForTimeout(400);
  }
  check(`[${tag}] reading text shown`, !!got.READING);
  check(`[${tag}] typing text shown`, !!got.TYPING);
  check(`[${tag}] no subtitle above the typing text (only the reading label remains in the reading phase)`, (got.labels ?? []).length === 0, JSON.stringify(got.labels));
  seen[tag] = got;
  await ctx.close();
}
const s = (v, l) => seen[`variant ${v} ${l}`] ?? {};
for (const lang of ['sr', 'en']) {
  check(`[${lang}] the reading texts of the two sessions differ`, s(1, lang).READING && s(1, lang).READING !== s(2, lang).READING);
  check(`[${lang}] the typing texts of the two sessions differ`, s(1, lang).TYPING && s(1, lang).TYPING !== s(2, lang).TYPING);
}
check('[sr] session 1 keeps the original texts', /^Srbija ima bogatu istoriju/.test(s(1, 'sr').READING ?? '') && /^Prema popisu stanovništva/.test(s(1, 'sr').TYPING ?? ''));
check('[sr] session 2: same topics (history / population of Serbia)', /Istorija Srbije/.test(s(2, 'sr').READING ?? '') && /Stanovništvo Srbije/.test(s(2, 'sr').TYPING ?? ''));
check('[en] session 2: same topics', /history of Serbia/.test(s(2, 'en').READING ?? '') && /population of Serbia/.test(s(2, 'en').TYPING ?? ''));
const words = (t) => (t ?? '').split(/\s+/).filter(Boolean).length;
console.log('words reading 1/2 (sr):', words(s(1, 'sr').READING), words(s(2, 'sr').READING), ' typing 1/2 (sr):', words(s(1, 'sr').TYPING), words(s(2, 'sr').TYPING));
check('no browser errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
