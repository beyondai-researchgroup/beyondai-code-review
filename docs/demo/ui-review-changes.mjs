// Review screen changes (2026-12): first file open with the documentation or chat beside it, layouts per mode, expandable chat, two suggested questions,
// scrolling up while the AI writes, stopping a reply, and the documentation (Standards section, no testing strategy / roadmap).
// Needs the Code Review backend with an Anthropic key. Opens the sessions of the demo participant directly (no signal check, no baseline).
// Env: FE (default http://localhost:4202), PSQL_DB. Usage: node ui-review-changes.mjs <researchId> <participantId> <outDir>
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
const where = (o) => `"ParticipantId"='${pid}' AND "ResearchId"=${rid} AND "SequenceOrder"=${o}`;
const base = `"ParticipantId"='${pid}' AND "ResearchId"=${rid}`;
const reset = () => psql(`UPDATE "ParticipantSession" SET "OpenedAt"=NULL,"OpenedBy"=NULL,"SignalCheckDoneAt"=NULL,"BaselineStartedAt"=NULL,"BaselineDoneAt"=NULL,"ReviewReleasedAt"=NULL,"IsFinished"=FALSE,"FinishedAt"=NULL WHERE ${base}`);
const openSession = (ord) => {
  reset();
  psql(`UPDATE "ParticipantSession" SET "IsFinished"=TRUE,"FinishedAt"=NOW() WHERE ${base} AND "SequenceOrder"<${ord}`);
  psql(`UPDATE "ParticipantSession" SET "OpenedAt"=NOW(),"SignalCheckDoneAt"=NOW(),"BaselineStartedAt"=NOW(),"BaselineDoneAt"=NOW(),"ReviewReleasedAt"=NOW() WHERE ${where(ord)}`);
};
const browser = await chromium.launch();
const errors = [];
const boxOf = async (page, sel) => (await page.locator(sel).first().boundingBox());
const newPage = async (theme = 'light') => {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  await ctx.addInitScript((t) => localStorage.setItem('theme-v2', t), theme);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  return { ctx, page };
};
const loadReview = async (page, extra = 'app-diff-viewer') => {
  await page.goto(`${FE}/?link=${tok}`);
  await page.waitForSelector('.file-item', { timeout: 60000 });
  await page.waitForSelector(extra, { timeout: 30000 });
  await sleep(2500);
};
const pct = (b, total) => Math.round((b.width / total) * 100);

// ---- Hybrid (AI mode): first file + documentation, chat on request --------------------------------------------------------------------------------
{
  openSession(1);
  const { ctx, page } = await newPage();
  await loadReview(page, 'app-report-view');
  const first = await page.locator('.file-item').first().getAttribute('class');
  check('hybrid: the first file is selected', /file-item--selected/.test(first), first);
  check('hybrid: its diff is on screen', (await page.locator('.diff-line, .diff-body .line, .diff-body').count()) > 0 && (await page.locator('.diff-filename').innerText()).length > 3);
  const sections = await page.locator('.report-view__section-title').allInnerTexts();
  check('hybrid: the documentation is beside the diff', sections.length >= 15, String(sections.length));
  check('hybrid: Standards and guidelines section exists, last', /Standardi/i.test(sections.at(-1) ?? ''), sections.at(-1));
  check('hybrid: no testing strategy and no roadmap', !sections.some((s) => /Strategija testiranja|Plan daljeg razvoja/i.test(s)), sections.join(' | '));
  check('hybrid: 17 sections', sections.length === 17, String(sections.length));
  const vw = 1500;
  const bFiles = await boxOf(page, 'app-file-list');
  const bDiff = await boxOf(page, 'app-diff-viewer');
  const bDocs = await boxOf(page, 'app-report-view');
  check('hybrid: files / diff / documentation about 14 / 38 / 48 percent', Math.abs(pct(bFiles, vw) - 14) <= 3 && Math.abs(pct(bDiff, vw) - 38) <= 4 && Math.abs(pct(bDocs, vw) - 48) <= 4, `${pct(bFiles, vw)}/${pct(bDiff, vw)}/${pct(bDocs, vw)}`);
  await page.screenshot({ path: `${out}/hybrid-1-open.png` });
  // the standards section carries the standards
  await page.locator('.report-view__section-header', { hasText: /Standardi/ }).click();
  await sleep(500);
  const std = await page.locator('.report-view__section-body').last().innerText();
  check('hybrid: standards section names the standards', /RFC 6962/.test(std) && /OWASP/.test(std) && /Redis/.test(std), std.slice(0, 200));
  // chat
  await page.click('.hybrid-chat-fab');
  await page.waitForSelector('app-chat', { timeout: 10000 });
  await sleep(4000);
  const chips = await page.locator('.chips-row .chip').allInnerTexts();
  check('hybrid chat: two suggested questions', chips.length === 2, chips.join(' | '));
  const rightBefore = pct(await boxOf(page, 'app-chat'), vw);
  await page.screenshot({ path: `${out}/hybrid-2-chat.png` });
  const docsBefore = await boxOf(page, 'app-report-view');
  await page.click('.hybrid-panel-stack__chat-header .chat-expand-btn');
  await sleep(500);
  const docsAfter = await boxOf(page, 'app-report-view');
  check('hybrid chat: Expand gives the chat more room (documentation shrinks)', docsAfter.height < docsBefore.height - 100, `${docsBefore.height} -> ${docsAfter.height}`);
  await page.screenshot({ path: `${out}/hybrid-3-expanded.png` });
  await page.click('.hybrid-panel-stack__chat-header .chat-expand-btn');
  await sleep(500);
  const docsBack = await boxOf(page, 'app-report-view');
  check('hybrid chat: Collapse restores the layout', Math.abs(docsBack.height - docsBefore.height) < 8, `${docsBefore.height} vs ${docsBack.height}`);

  // a long answer: scroll up while it streams, then stop it, then write again
  await page.fill('.message-input', 'Objasni detaljno, tačku po tačku i sa najmanje deset pasusa, šta radi ovaj PR i zašto, uključujući sve fajlove.');
  await page.click('.send-btn');
  await page.waitForSelector('.send-btn--stop', { timeout: 10000 });
  await page.waitForFunction(() => { const a = document.querySelector('.messages-area'); return a && a.scrollHeight > a.clientHeight + 150; }, null, { timeout: 40000 });
  await page.evaluate(() => { const a = document.querySelector('.messages-area'); a.scrollTop = 0; });
  await sleep(300);
  await page.evaluate(() => document.querySelector('.messages-area').dispatchEvent(new WheelEvent('wheel', { deltaY: -120 })));
  await sleep(2500);
  const top = await page.evaluate(() => document.querySelector('.messages-area').scrollTop);
  const still = await page.locator('.send-btn--stop').count();
  check('chat: scrolling up while the AI writes is not pulled back to the bottom', top < 60 && still === 1, `scrollTop=${top}, stopButton=${still}`);
  await page.screenshot({ path: `${out}/hybrid-4-streaming.png` });
  await page.click('.send-btn--stop');
  await sleep(1500);
  check('chat: Stop ends the reply (send button is back)', (await page.locator('.send-btn--stop').count()) === 0 && (await page.locator('.send-btn').count()) === 1);
  const lastReply = (await page.locator('.message--ai').last().innerText()).replace(/\s+/g, ' ');
  check('chat: the stopped reply is marked', /odgovor prekinut/i.test(lastReply), lastReply.slice(-80));
  await page.fill('.message-input', 'Hvala. Samo jedno kratko pitanje: koji je tip zaključavanja?');
  await page.click('.send-btn');
  await page.waitForSelector('.send-btn--stop', { timeout: 10000 });
  await page.waitForSelector('.send-btn:not(.send-btn--stop)', { timeout: 60000 });
  const replies = await page.locator('.message--ai').count();
  check('chat: a new message works right after stopping (second reply arrived)', replies >= 2, String(replies));
  await ctx.close();
}

// ---- Report: files | diff | documentation -----------------------------------------------------------------------------------------------------------
{
  openSession(2);
  const { ctx, page } = await newPage();
  await loadReview(page, 'app-report-view');
  const first = await page.locator('.file-item').first().getAttribute('class');
  check('report: first file selected with the diff on screen', /file-item--selected/.test(first) && (await page.locator('.diff-filename').innerText()).length > 3);
  const vw = 1500;
  const bFiles = await boxOf(page, 'app-file-list');
  const bDiff = await boxOf(page, 'app-diff-viewer');
  const bDocs = await boxOf(page, 'app-report-view');
  check('report: files / diff / documentation about 16 / 42 / 42 percent', Math.abs(pct(bFiles, vw) - 16) <= 3 && Math.abs(pct(bDiff, vw) - 42) <= 4 && Math.abs(pct(bDocs, vw) - 42) <= 4, `${pct(bFiles, vw)}/${pct(bDiff, vw)}/${pct(bDocs, vw)}`);
  await page.screenshot({ path: `${out}/report-1.png` });
  await ctx.close();
}

// ---- classic AI mode: files | diff | chat (session id 2 = AI) ---------------------------------------------------------------------------------------
{
  psql(`UPDATE "ParticipantSession" SET "SessionId"=2 WHERE ${where(2)}`);
  openSession(2);
  const { ctx, page } = await newPage('dark');
  await loadReview(page, 'app-chat');
  const first = await page.locator('.file-item').first().getAttribute('class');
  check('ai: first file selected with the diff on screen', /file-item--selected/.test(first) && (await page.locator('.diff-filename').innerText()).length > 3);
  const vw = 1500;
  const bFiles = await boxOf(page, 'app-file-list');
  const bDiff = await boxOf(page, 'app-diff-viewer');
  const bChat = await boxOf(page, 'app-chat');
  check('ai: files / diff / chat about 16 / 42 / 42 percent', Math.abs(pct(bFiles, vw) - 16) <= 3 && Math.abs(pct(bDiff, vw) - 42) <= 4 && Math.abs(pct(bChat, vw) - 42) <= 4, `${pct(bFiles, vw)}/${pct(bDiff, vw)}/${pct(bChat, vw)}`);
  await sleep(2500);
  check('ai: two suggested questions', (await page.locator('.chips-row .chip').count()) === 2);
  await page.screenshot({ path: `${out}/ai-1.png` });
  await page.click('.chat-stack__header .chat-expand-btn');
  await sleep(600);
  const wide = pct(await boxOf(page, 'app-chat'), vw);
  check('ai: Expand makes the chat about 70 percent wide', wide >= 62 && wide <= 76, String(wide));
  await page.screenshot({ path: `${out}/ai-2-expanded.png` });
  await page.click('.chat-stack__header .chat-expand-btn');
  await sleep(600);
  check('ai: Collapse restores it', Math.abs(pct(await boxOf(page, 'app-chat'), vw) - 42) <= 4);
  await ctx.close();
  psql(`UPDATE "ParticipantSession" SET "SessionId"=3 WHERE ${base} AND "SessionId"=2`);
}
reset();
check('no console errors', errors.length === 0, errors.slice(0, 4).join(' | '));
await browser.close();
console.log(`\n${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
