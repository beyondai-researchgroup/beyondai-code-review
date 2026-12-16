// The participant's step page: pressing the booking step while no time slot is free shows an information message, not an error.
// Server answers are simulated (no database is touched). Env: FE (default http://localhost:4306). Usage: node ui-portal-no-slots.mjs <outDir>
import { createRequire } from 'node:module';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const FE = process.env.FE ?? 'http://localhost:4306';
let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { (cond ? ok++ : bad++); console.log(cond ? 'PASS' : 'FAIL', name, cond ? '' : extra); };
const browser = await chromium.launch();
const errors = [];
for (const lang of ['sr', 'en']) {
  for (const [reason, status] of [['NO_SLOTS_AVAILABLE', 409], ['ENGINE_UNAVAILABLE', 503]]) {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/api/portal/tok', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      lang, studyName: 'Study', showBranding: false, items: [{ stepId: 7, title: lang === 'sr' ? 'Zakazivanje Sesije 2' : 'Booking Session 2', state: 'AVAILABLE', canOpen: true, kind: 'step' }] }) }));
    await page.route('**/api/portal/tok/steps/7/open', (r) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: reason }) }));
    await page.goto(`${FE}/p/tok`);
    await page.locator('[data-testid=portal-item-7] button').click();
    const tag = `${lang} ${reason}`;
    if (reason === 'NO_SLOTS_AVAILABLE') {
      await page.waitForSelector('[data-testid=portal-no-slots]');
      const text = (await page.locator('[data-testid=portal-no-slots]').innerText()).trim();
      check(`[${tag}] information message about no available slots`, lang === 'sr' ? /nema dostupnih termina/.test(text) : /no available time slots/.test(text), text);
      check(`[${tag}] not shown as an error`, (await page.locator('[data-testid=portal-open-error]').count()) === 0);
      await page.screenshot({ path: `${process.argv[2] ?? '.'}/portal-no-slots-${lang}.png` });
    } else {
      await page.waitForSelector('[data-testid=portal-open-error]');
      check(`[${tag}] other failures still show the general message`, (await page.locator('[data-testid=portal-no-slots]').count()) === 0);
    }
    await ctx.close();
  }
}
check('no browser errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
