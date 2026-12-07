// Browser check of the lab database panel on the lab sessions page. Run while a TEST lab is up (node lab-sync-test.mjs --keep).
// Usage: node ui-lab-sync.mjs <screenshot-dir>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { token, sleep } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');

const out = process.argv[2] ?? 'shots';
const note = 'iz laboratorije ' + Date.now();
fs.mkdirSync(out, { recursive: true });
let okN = 0, badN = 0;
const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, x); };
const q = (db, sql) => spawnSync('docker', ['exec', 'beyondai-protocol-pg', 'psql', '-U', 'postgres', '-d', db, '-At', '-c', sql], { encoding: 'utf8' }).stdout.trim();
if (q('postgres', `SELECT 1 FROM pg_database WHERE datname = 'neon_sim'`) !== '1') throw new Error('Start the test lab first: node lab-sync-test.mjs --keep');

const browser = await chromium.launch();
const errors = [];
const page = await (await browser.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('dialog', (d) => d.accept());
const researcher = { id: 1, email: 'lab-test@example.test', firstName: 'Lab', lastName: 'Test', isSuperAdmin: true, researchIds: [], researches: [], researchRoles: {} };
// a browser that still remembers another research from development work
await page.addInitScript(([t, r]) => { localStorage.setItem('admin-token', t); localStorage.setItem('admin-researcher', JSON.stringify(r)); if (!sessionStorage.getItem('admin-selected-research')) sessionStorage.setItem('admin-selected-research', '355'); }, [token, researcher]);

await page.goto('http://localhost:4302/lab-sessions');
await page.getByTestId('lab-sync').waitFor({ timeout: 30000 });
await sleep(2500);
await page.screenshot({ path: `${out}/1-clean.png`, fullPage: true });
check('panel shown, nothing to push', await page.getByTestId('lab-sync-clean').isVisible() && await page.getByTestId('lab-push').isDisabled());
check('the lab research is selected and its participants listed', await page.locator('[data-participant="zzlab1"]').isVisible());

q('sim_lab', `UPDATE "ParticipantSession" SET "Notes" = '${note}' WHERE "ParticipantId" = 'zzlab2' AND "SessionId" = 1`);
await page.getByTestId('lab-sync-pending').waitFor({ timeout: 20000 });
const pending = await page.getByTestId('lab-sync-pending').innerText();
check('pending change is named', pending.includes('zzlab2') && pending.includes('stanje sesije'), pending);

await page.getByTestId('lab-pull').click();
await page.getByTestId('lab-discard').waitFor({ timeout: 20000 });
check('pull refused while there are results to push', (await page.getByTestId('lab-sync-message').innerText()).includes('Prvo prenesi'));
await page.screenshot({ path: `${out}/2-pending.png` });

await page.getByTestId('lab-push').click();
await page.getByTestId('lab-sync-clean').waitFor({ timeout: 20000 });
check('pushed', (await page.getByTestId('lab-sync-message').innerText()).includes('Preneto u Neon'));
check('arrived online', q('neon_sim', `SELECT "Notes" FROM "ParticipantSession" WHERE "ParticipantId" = 'zzlab2' AND "SessionId" = 1`) === note);
await page.screenshot({ path: `${out}/3-pushed.png` });

q('neon_sim', `UPDATE "Participant" SET "ParticipantCode" = '${note.slice(-4)}' WHERE "ParticipantId" = 'zzlab2'`);
await page.getByTestId('lab-pull').click();
await sleep(4000);
check('pull brings online changes', q('sim_lab', `SELECT "ParticipantCode" FROM "Participant" WHERE "ParticipantId" = 'zzlab2'`) === note.slice(-4));
check('pull message', (await page.getByTestId('lab-sync-message').innerText()).includes('Preuzeto sa Neon-a'));
check('no page errors', errors.length === 0, errors.join('; '));
await browser.close();
console.log(`${okN} passed, ${badN} failed`);
process.exit(badN ? 1 : 0);
