// The "play the sound signal" button on the participant page: only between opening the first lab session and the start of the instrument setup.
//   ADMIN_FE=http://localhost:4402 PSQL_DB=<throwaway db> node ui-play-signal.mjs <screenshot-dir> [researchId] [participantId]
// The database must hold the participant with session 1 opened (and the introduction finished); the test sets BaselineStartedAt itself.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { token, psql } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const out = process.argv[2]; const RID = Number(process.argv[3] ?? 343); const PID = process.argv[4] ?? 'demo01';
const FE = process.env.ADMIN_FE ?? 'http://localhost:4302';
if (!process.env.PSQL_DB) throw new Error('set PSQL_DB to a throwaway database');
fs.mkdirSync(out, { recursive: true });
let okN = 0, badN = 0; const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };
const researcher = { id: 1, email: 'researcher@example.org', firstName: 'Test', lastName: 'Researcher', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
const sql = (set) => psql(`UPDATE "ParticipantSession" ps SET ${set} FROM "Participant" p WHERE p."Guid"=ps."ParticipantGuid" AND p."ParticipantId"='${PID}' AND ps."SequenceOrder"=1`);

const browser = await chromium.launch(); const errors = [];
async function open(lang) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(([t, r, id, l]) => {
    localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); localStorage.setItem('admin-lang', l); sessionStorage.setItem('admin-selected-research', String(id));
    // record what is played instead of listening to it
    window.__played = [];
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      createOscillator() {
        const osc = super.createOscillator(); const entry = {};
        const start = osc.start.bind(osc), stop = osc.stop.bind(osc);
        osc.start = (...a) => { entry.freq = osc.frequency.value; entry.startedAt = this.currentTime; window.__played.push(entry); return start(...a); };
        osc.stop = (when) => { entry.ms = Math.round((when - entry.startedAt) * 1000); return stop(when); };
        return osc;
      }
    };
  }, [token, researcher, String(RID), lang]);
  await page.goto(`${FE}/protocol-participants/${PID}`);
  await page.waitForSelector('[data-testid="tl-sessions"]', { timeout: 30000 });
  if (!(await page.locator('[data-testid="lab-substeps"]').count())) await page.click('[data-testid="tl-sessions-toggle"]');
  await page.waitForSelector('[data-testid="lab-substeps"]', { timeout: 15000 });
  return { ctx, page };
}

await sql('"BaselineStartedAt"=NULL, "BaselineDoneAt"=NULL');
for (const lang of ['sr', 'en']) {
  const { ctx, page } = await open(lang);
  const btn = page.locator('[data-testid="lab-play-signal"]');
  check(`${lang}: the button is there once the first session is open`, (await btn.count()) === 1, String(await btn.count()));
  check(`${lang}: it sits on the "open session 1" part`, (await page.locator('.sub-step[data-key="OPEN"][data-order="1"] [data-testid="lab-play-signal"]').count()) === 1);
  check(`${lang}: its label is translated`, (await btn.innerText()).trim() === (lang === 'sr' ? 'Pusti zvučni signal' : 'Play the sound signal'), await btn.innerText());
  await btn.click(); await page.waitForTimeout(600); await btn.click(); await page.waitForTimeout(600);
  const played = await page.evaluate(() => window.__played);
  check(`${lang}: every click plays one 800 Hz, 350 ms signal`, played.length === 2 && played.every((p) => p.freq === 800 && p.ms === 350), JSON.stringify(played));
  if (lang === 'sr') await page.locator('.sub-step[data-key="OPEN"][data-order="1"]').screenshot({ path: `${out}/play-signal.png` });
  await ctx.close();
}

// the instrument setup starts: the page refreshes by itself and the button goes away
const { ctx, page } = await open('sr');
await sql('"BaselineStartedAt"=NOW()');
await page.waitForSelector('[data-testid="lab-play-signal"]', { state: 'detached', timeout: 20000 }).catch(() => {});
check('gone once the instrument setup has started', (await page.locator('[data-testid="lab-play-signal"]').count()) === 0);
await sql('"BaselineStartedAt"=NULL, "OpenedAt"=NULL');
await page.reload(); await page.waitForSelector('[data-testid="tl-sessions"]', { timeout: 30000 });
if (!(await page.locator('[data-testid="lab-substeps"]').count())) await page.click('[data-testid="tl-sessions-toggle"]');
await page.waitForSelector('[data-testid="lab-substeps"]', { timeout: 15000 });
check('not there before the session is opened', (await page.locator('[data-testid="lab-play-signal"]').count()) === 0);
await ctx.close();
await browser.close();
check('no browser errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\n${okN} passed, ${badN} failed`); process.exit(badN ? 1 : 0);
