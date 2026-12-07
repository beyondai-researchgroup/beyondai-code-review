// Screenshots the READING and TYPING baseline screens at two window sizes without touching the real baseline state (the status answer is mocked).
import { createRequire } from 'node:module';
import { psql, sleep } from './dry-run-helpers.mjs';
const { chromium } = createRequire('C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin/package.json')('playwright');
const tok = psql(`SELECT "Token" FROM "SurveyAccessToken" WHERE "SurveyType"='CODE_REVIEW' AND "ParticipantId"='demo01'`);
const out = 'C:/Users/Andrej/AppData/Local/Temp/claude/6c1ebbe9342ac194/4a54bbef-d41d-46df-90ae-1f8ab90d5834/scratchpad/';
const b = await chromium.launch();
for (const [w, h] of [[1920, 1080], [1366, 768]]) {
  for (const phase of ['READING', 'TYPING']) {
    const page = await b.newPage({ viewport: { width: w, height: h } });
    const order = ['EYES_OPEN', 'EYES_CLOSED', 'REST', 'READING', 'TYPING'];
    const idx = order.indexOf(phase);
    const now = Date.now();
    const phases = order.slice(0, idx + 1).map((p, i) => ({ phase: p, startedAt: new Date(now - (idx - i) * 60000 - 5000).toISOString(), endedAt: i < idx ? new Date(now - (idx - i - 1) * 60000 - 5000).toISOString() : null, typedChars: null }));
    await page.route('**/api/study/baseline/status', (r) => r.fulfill({ json: { participantId: 'demo01', sessionId: 4, sessionName: 'Hybrid', order, durationSeconds: 60, done: false, phases, eeg: { required: true, connected: true } } }));
    await page.goto('http://localhost:4202/?link=' + tok);
    await page.waitForSelector('[data-testid=baseline]', { timeout: 20000 });
    await sleep(1500);
    const m = await page.evaluate(() => ({ docH: document.documentElement.scrollHeight, winH: window.innerHeight, card: document.querySelector('[data-testid=baseline]').getBoundingClientRect().height }));
    console.log(`${w}x${h} ${phase}`, JSON.stringify(m), m.docH <= m.winH ? 'NO SCROLL' : 'SCROLLS');
    await page.screenshot({ path: `${out}bl-${phase}-${w}.png` });
    await page.close();
  }
}
await b.close();
