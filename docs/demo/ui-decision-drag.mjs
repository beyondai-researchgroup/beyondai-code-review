// The decision dialog can be moved with the mouse by its title bar (moved, never resized), stays reachable on the screen, and a drag that ends over
// the backdrop does not close it. Needs the Code Review backend (real review) and the frontend. Opens a session of the demo participant directly.
// Env: FE (default http://localhost:4202), PSQL_DB. Usage: node ui-decision-drag.mjs <researchId> <participantId> <outDir>
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { psql, sleep } from './dry-run-helpers.mjs';

const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const FE = process.env.FE ?? 'http://localhost:4202';
const [rid, pid, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { (cond ? ok++ : bad++); console.log(cond ? 'PASS' : 'FAIL', name, cond ? '' : extra); };
const tok = psql(`SELECT t."Token" FROM "SurveyAccessToken" t JOIN "Participant" p ON p."Guid" = t."ParticipantGuid" WHERE t."SurveyType"='CODE_REVIEW' AND p."ParticipantId"='${pid}' AND p."ResearchId"=${rid}`);
const base = `"ParticipantId"='${pid}' AND "ResearchId"=${rid}`;
psql(`UPDATE "ParticipantSession" SET "OpenedAt"=NULL,"OpenedBy"=NULL,"SignalCheckDoneAt"=NULL,"BaselineStartedAt"=NULL,"BaselineDoneAt"=NULL,"ReviewReleasedAt"=NULL,"IsFinished"=FALSE,"FinishedAt"=NULL WHERE ${base}`);
psql(`UPDATE "ParticipantSession" SET "IsFinished"=TRUE,"FinishedAt"=NOW() WHERE ${base} AND "SequenceOrder"<1`);
psql(`UPDATE "ParticipantSession" SET "OpenedAt"=NOW(),"SignalCheckDoneAt"=NOW(),"BaselineStartedAt"=NOW(),"BaselineDoneAt"=NOW(),"ReviewReleasedAt"=NOW() WHERE ${base} AND "SequenceOrder"=1`);

const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem('theme-v2', 'light'));
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
await page.goto(`${FE}/?link=${tok}`);
await page.waitForSelector('.file-item', { timeout: 60000 });
await sleep(1500);
await page.locator('.finish-btn').click();
await page.waitForSelector('.modal-dialog');
const dlg = page.locator('.modal-dialog');
const handle = page.locator('[data-testid=decision-drag-handle]');
// type a comment first: moving must not lose it (and the hint line disappears, which changes the height)
await page.locator('#review-comment').fill('Moj komentar');
await sleep(150);
const b0 = await dlg.boundingBox();
check('the dialog starts centred', Math.abs((b0.x + b0.width / 2) - 700) < 3 && Math.abs((b0.y + b0.height / 2) - 450) < 40, JSON.stringify(b0));
check('the title bar shows a grab cursor', (await handle.evaluate((e) => getComputedStyle(e).cursor)) === 'grab');

// drag the title bar to the left and down
const hb = await handle.boundingBox();
const sx = hb.x + 60, sy = hb.y + hb.height / 2;
await page.mouse.move(sx, sy);
await page.mouse.down();
await page.mouse.move(sx - 250, sy + 60, { steps: 8 });
await page.mouse.up();
const b1 = await dlg.boundingBox();
check('the dialog moved left', Math.abs((b1.x - b0.x) + 250) <= 2, `${b0.x} -> ${b1.x}`);
check('the dialog moved down', Math.abs((b1.y - b0.y) - 60) <= 2, `${b0.y} -> ${b1.y}`);
check('the size did not change', Math.abs(b1.width - b0.width) < 1 && Math.abs(b1.height - b0.height) < 1, `${b0.width}x${b0.height} -> ${b1.width}x${b1.height}`);
check('the dialog is still open after the drag', (await dlg.count()) === 1);
check('the comment is kept', (await page.locator('#review-comment').inputValue()) === 'Moj komentar');

// a drag that ends over the dark backdrop must not close it
const hb2 = await handle.boundingBox();
await page.mouse.move(hb2.x + 60, hb2.y + hb2.height / 2);
await page.mouse.down();
await page.mouse.move(40, 400, { steps: 6 });
await page.mouse.up();
await sleep(200);
check('a drag released over the backdrop keeps the dialog open', (await dlg.count()) === 1);
const b2 = await dlg.boundingBox();
check('it cannot be dragged completely off the screen (80 px stay visible)', b2.x + b2.width >= 79 && b2.x <= 1400 - 79, JSON.stringify(b2));
check('the title bar stays on the screen', b2.y >= 0 && b2.y <= 900 - 40, JSON.stringify(b2));

// drag far up and right: the title bar must stay reachable
const hb3 = await handle.boundingBox();
await page.mouse.move(hb3.x + 60, hb3.y + 10);
await page.mouse.down();
await page.mouse.move(1500, -200, { steps: 6 });
await page.mouse.up();
const b3 = await dlg.boundingBox();
check('dragged far up and right it stays reachable', b3.y >= 0 && b3.x <= 1400 - 79, JSON.stringify(b3));
await page.screenshot({ path: `${out}/decision-moved.png` });
// bring it back to the middle by its title bar (the close button was moved out of sight with it)
const hb3b = await handle.boundingBox();
await page.mouse.move(hb3b.x + 40, hb3b.y + hb3b.height / 2);
await page.mouse.down();
await page.mouse.move(600, 300, { steps: 8 });
await page.mouse.up();

// a click on the close button still closes (and is not taken for a drag), a click on the backdrop closes too
await page.locator('.modal-close').click();
await sleep(200);
check('the close button still works', (await page.locator('.modal-dialog').count()) === 0);
await page.locator('.finish-btn').click();
await page.waitForSelector('.modal-dialog');
const b4 = await dlg.boundingBox();
await page.mouse.click(10, 10);
await sleep(200);
check('a plain click on the backdrop still closes the dialog', (await page.locator('.modal-dialog').count()) === 0);
check('a dialog opened again starts centred (a new one)', Math.abs((b4.x + b4.width / 2) - 700) < 3, JSON.stringify(b4));

// touch-style: the handle works with a pointer too (a second drag after reopening)
await page.locator('.finish-btn').click();
await page.waitForSelector('.modal-dialog');
const hb5 = await handle.boundingBox();
await page.mouse.move(hb5.x + 60, hb5.y + hb5.height / 2);
await page.mouse.down();
await page.mouse.move(hb5.x + 160, hb5.y + hb5.height / 2 + 40, { steps: 5 });
await page.mouse.up();
const b5 = await dlg.boundingBox();
check('it can be moved again after reopening', Math.abs(b5.x - b4.x - 100) <= 2, `${b4.x} -> ${b5.x}`);
check('no browser errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
