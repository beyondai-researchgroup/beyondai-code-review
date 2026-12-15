// The fitting guide before the signal check (participant side), in a real browser. The server answers are simulated (no database is touched).
// Env: FE (default http://localhost:4202). Usage: node ui-device-fit.mjs <outDir>
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const FE = process.env.FE ?? 'http://localhost:4202';
const out = process.argv[2] ?? 'device-fit-shots';
fs.mkdirSync(out, { recursive: true });
let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { (cond ? ok++ : bad++); console.log(cond ? 'PASS' : 'FAIL', name, cond ? '' : extra); };

const base = (over) => ({ participantId: 'p99', language: 'sr', sessionId: 1, sessionName: 'Intro', labSession: true, isTestParticipant: false, showBranding: false, allFinished: false, ...over });
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

const browser = await chromium.launch();
const errors = [];

/** A page whose server answers are simulated: `state.login` is what the login says now, `calls` records the signal calls. */
async function open(ctxOpts, lang, state) {
  const ctx = await browser.newContext(ctxOpts);
  await ctx.addInitScript(([l, t]) => { localStorage.setItem('lang', l); localStorage.setItem('theme-v2', t); }, [lang, ctxOpts.theme ?? 'light']);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  const calls = { complete: 0, status: 0 };
  await page.route('**/api/study/link-login', (r) => json(r, state.login()));
  await page.route('**/api/study/signal/status', (r) => { calls.status++; json(r, { done: false, sessionId: state.sessionId, connected: true, contact: null, eegQuality: null }); });
  await page.route('**/api/study/signal/complete', (r) => { calls.complete++; state.signalDone = true; json(r, { done: true }); });
  return { ctx, page, calls };
}

for (const [lang, theme] of [['sr', 'light'], ['en', 'dark']]) {
  const state = {
    sessionId: 1, signalDone: false,
    login() { return base({ sessionId: this.sessionId, language: lang, signalCheckPending: !this.signalDone, baselinePending: this.signalDone }); },
  };
  const { ctx, page, calls } = await open({ viewport: { width: 1280, height: 800 }, theme }, lang, state);
  await page.goto(`${FE}/?link=tok`);
  await page.waitForSelector('[data-testid=device-fit]', { timeout: 30000 });
  const tag = `${lang}-${theme}`;

  check(`[${tag}] the fitting guide comes first, the signal check is not shown yet`, (await page.locator('[data-testid=signal-check]').count()) === 0);
  check(`[${tag}] four steps`, (await page.locator('[data-testid^=device-fit-step-]').count()) === 4);
  await page.waitForFunction(() => [...document.querySelectorAll('.fit-step__art img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 15000 }).catch(() => {});
  const loaded = await page.$$eval('.fit-step__art img', (imgs) => imgs.map((i) => i.naturalWidth > 0));
  check(`[${tag}] all four drawings load`, loaded.length === 4 && loaded.every(Boolean), JSON.stringify(loaded));
  const srcs = await page.$$eval('.fit-step__art img', (imgs) => imgs.map((i) => i.getAttribute('src')));
  check(`[${tag}] the drawings are in the participant's language`, srcs.every((s) => s.endsWith(`-${lang}.svg`)), srcs.join(','));
  const title = (await page.locator('.fit-title').innerText()).trim();
  check(`[${tag}] title in the participant's language`, title === (lang === 'sr' ? 'Postavljanje uređaja' : 'Fitting the device'), title);

  const btn = page.locator('[data-testid=device-fit-continue]');
  const box = await btn.boundingBox();
  check(`[${tag}] the button is in view without scrolling (sticky)`, !!box && box.y + box.height <= 800, JSON.stringify(box));
  const bar = await page.locator('.fit-actions').boundingBox();
  check(`[${tag}] the button bar rests on the bottom edge of the window`, !!bar && Math.abs(bar.y + bar.height - 800) <= 1, JSON.stringify(bar));
  await page.screenshot({ path: `${out}/${tag}-top.png` });
  await page.setViewportSize({ width: 1280, height: 1500 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${tag}-full.png` });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('.landing-body').scrollTo(0, 1e6));
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/${tag}-bottom.png` });
  const endBoxes = await Promise.all([page.locator('.fit-next').boundingBox(), btn.boundingBox()]);
  check(`[${tag}] at the end of the page the button sits below the steps`, !!endBoxes[0] && !!endBoxes[1] && endBoxes[1].y > endBoxes[0].y + endBoxes[0].height - 1, JSON.stringify(endBoxes));
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  check(`[${tag}] no sideways scrolling`, !overflowX);

  // The page drops ?link= from the address, so the participant reopens the link: the guide was not confirmed yet, so it is shown again.
  await page.goto(`${FE}/?link=tok`);
  await page.waitForSelector('[data-testid=device-fit]');
  check(`[${tag}] not confirmed: shown again when the link is opened again`, true);

  await page.locator('[data-testid=device-fit-continue]').click();
  await page.waitForSelector('[data-testid=signal-check]', { timeout: 15000 });
  check(`[${tag}] after "continue" the signal check follows, with its own button`, (await page.locator('[data-testid=signal-continue]').count()) === 1);
  check(`[${tag}] the guide is gone`, (await page.locator('[data-testid=device-fit]').count()) === 0);
  await page.screenshot({ path: `${out}/${tag}-signal.png` });

  await page.goto(`${FE}/?link=tok`);
  await page.waitForSelector('[data-testid=signal-check]', { timeout: 15000 });
  check(`[${tag}] opening the link again during the signal check does not show the guide again`, (await page.locator('[data-testid=device-fit]').count()) === 0);

  check(`[${tag}] the signal check's own button still finishes the check`, await (async () => {
    await page.locator('[data-testid=signal-continue]').click();
    await page.waitForFunction(() => !document.querySelector('[data-testid=signal-check]'), null, { timeout: 15000 });
    return calls.complete === 1;
  })());

  // Session 2: another session id, so the guide is shown once more before its signal check.
  state.sessionId = 3; state.signalDone = false;
  await page.goto(`${FE}/?link=tok`);
  await page.waitForSelector('[data-testid=device-fit]', { timeout: 30000 });
  check(`[${tag}] before the second session the guide is shown again`, true);
  await ctx.close();
}

// A phone-sized window: one column, nothing cut off.
{
  const state = { sessionId: 1, signalDone: false, login() { return base({ sessionId: 1, signalCheckPending: true }); } };
  const { ctx, page } = await open({ viewport: { width: 390, height: 800 }, theme: 'light' }, 'sr', state);
  await page.goto(`${FE}/?link=tok`);
  await page.waitForSelector('[data-testid=device-fit]', { timeout: 30000 });
  await page.waitForTimeout(500);
  const cols = await page.evaluate(() => new Set([...document.querySelectorAll('.fit-step')].map((e) => Math.round(e.getBoundingClientRect().left))).size);
  check('[phone] one column', cols === 1, String(cols));
  check('[phone] no sideways scrolling', !(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)));
  await page.screenshot({ path: `${out}/phone-top.png` });
  await page.evaluate(() => document.querySelector('.landing-body').scrollTo(0, 1e6));
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/phone-bottom.png` });
  await ctx.close();
}

// A session without a signal check (the signal check is off for it): the guide never appears.
{
  const state = { login() { return base({ sessionId: 3, signalCheckPending: false, baselinePending: true }); } };
  const { ctx, page } = await open({ viewport: { width: 1280, height: 800 }, theme: 'light' }, 'sr', state);
  await page.goto(`${FE}/?link=tok`);
  await page.waitForTimeout(2500);
  check('[no signal check] the guide is not shown', (await page.locator('[data-testid=device-fit]').count()) === 0);
  await ctx.close();
}

await browser.close();
check('no browser errors', errors.length === 0, errors.slice(0, 5).join(' | '));
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
