// Records the silent tutorial of the Code Review app (AI mode, Hybrid mode, NASA-TLX) with Playwright.
// Overlays (captions, highlight ring, cursor, title cards) are injected into the pages; timings for later speed-ups go to timeline.json.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const NASA = 'C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin';
const { chromium } = createRequire(`${NASA}/package.json`)('playwright');
const OUT = path.resolve('rec-layout');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const CR = 'http://localhost:4202/';
const TLX = 'http://localhost:4201/';

// ---------------------------------------------------------------------------------------------- overlay (runs in every page)
const overlay = () => {
  if (window.__tut) return;
  const css = `
  .tut{position:fixed;pointer-events:none;user-select:none;z-index:2147483647;font-family:"Segoe UI",system-ui,sans-serif;box-sizing:border-box}
  #tut-cap{left:0;right:0;top:0;height:72px;background:#10251a;color:#fff;display:none;align-items:center;gap:18px;padding:0 28px;box-shadow:0 2px 14px rgba(0,0,0,.35)}
  #tut-cap .tag{font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#10251a;background:#f4b942;border-radius:6px;padding:6px 10px;white-space:nowrap}
  #tut-cap .txt{font-size:25px;line-height:1.2;font-weight:500}
  #tut-cap .txt b{color:#f4b942;font-weight:700}
  #tut-ring{border:4px solid #f4b942;border-radius:10px;box-shadow:0 0 0 4px rgba(244,185,66,.25),0 0 22px rgba(244,185,66,.55);display:none;transition:all .35s ease}
  #tut-cursor{width:28px;height:28px;left:-50px;top:-50px;transition:left .7s cubic-bezier(.4,0,.2,1),top .7s cubic-bezier(.4,0,.2,1);display:none;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}
  .tut-ripple{width:14px;height:14px;border-radius:50%;border:3px solid #f4b942;background:rgba(244,185,66,.35);transform:translate(-50%,-50%) scale(1);animation:tutr .55s ease-out forwards}
  @keyframes tutr{to{transform:translate(-50%,-50%) scale(3.4);opacity:0}}
  #tut-card{z-index:2147483000;inset:0;background:linear-gradient(135deg,#0d2117 0%,#1c4a33 100%);color:#fff;display:none;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:60px}
  #tut-card h1{color:#fff !important;font-size:60px;line-height:1.1;margin:0 0 22px;font-weight:700;max-width:1200px}
  #tut-card p{font-size:28px;margin:6px 0;color:#c8e6d4;max-width:1100px}
  #tut-card .chips{display:flex;gap:14px;margin-top:34px;flex-wrap:wrap;justify-content:center}
  #tut-card .chips span{font-size:22px;border:2px solid #f4b942;color:#f4b942;border-radius:999px;padding:8px 20px}
  #tut-badge{right:24px;bottom:24px;background:rgba(16,37,26,.92);color:#f4b942;font-size:20px;font-weight:700;border-radius:999px;padding:8px 18px;display:none}
  `;
  const make = () => {
    if (document.getElementById('tut-cap')) return;
    const st = document.createElement('style'); st.textContent = css; document.documentElement.appendChild(st);
    const add = (id, html = '') => { const d = document.createElement('div'); d.id = id; d.className = 'tut'; d.innerHTML = html; document.documentElement.appendChild(d); return d; };
    add('tut-cap', '<span class="tag"></span><span class="txt"></span>');
    add('tut-ring');
    add('tut-cursor', '<svg viewBox="0 0 28 28" width="28" height="28"><path d="M3 2 L3 21 L8 16.5 L11.5 24 L15 22.5 L11.5 15 L18.5 15 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>');
    add('tut-card');
    add('tut-badge');
    window.__tut.ready = true;
  };
  window.__tut = {
    ready: false,
    cap(tag, html) { const c = document.getElementById('tut-cap'); c.querySelector('.tag').textContent = tag; c.querySelector('.tag').style.display = tag ? '' : 'none'; c.querySelector('.txt').innerHTML = html; c.style.display = 'flex'; },
    hideCap() { document.getElementById('tut-cap').style.display = 'none'; },
    ring(r) { const e = document.getElementById('tut-ring'); if (!r) { e.style.display = 'none'; return; } const p = 6; e.style.display = 'block'; e.style.left = (r.x - p) + 'px'; e.style.top = (r.y - p) + 'px'; e.style.width = (r.w + 2 * p) + 'px'; e.style.height = (r.h + 2 * p) + 'px'; },
    cursor(x, y, instant) { const c = document.getElementById('tut-cursor'); c.style.display = 'block'; if (instant) { c.style.transition = 'none'; } c.style.left = x + 'px'; c.style.top = y + 'px'; if (instant) { void c.offsetWidth; c.style.transition = ''; } },
    hideCursor() { document.getElementById('tut-cursor').style.display = 'none'; },
    ripple() { const c = document.getElementById('tut-cursor'); const d = document.createElement('div'); d.className = 'tut tut-ripple'; d.style.left = (parseFloat(c.style.left) + 3) + 'px'; d.style.top = (parseFloat(c.style.top) + 3) + 'px'; document.documentElement.appendChild(d); setTimeout(() => d.remove(), 700); },
    card(html) { const c = document.getElementById('tut-card'); if (!html) { c.style.display = 'none'; return; } c.innerHTML = html; c.style.display = 'flex'; },
    badge(t) { const b = document.getElementById('tut-badge'); if (!t) { b.style.display = 'none'; return; } b.textContent = t; b.style.display = 'block'; },
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', make); else make();
};

// ---------------------------------------------------------------------------------------------- helpers
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, recordVideo: { dir: OUT, size: { width: 1600, height: 900 } } });
await context.addInitScript(overlay);
const page = await context.newPage();
const t0 = Date.now();
const now = () => (Date.now() - t0) / 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const timeline = { speeds: [], marks: {} };
const mark = (k) => { timeline.marks[k] = now(); console.log(k.padEnd(18), now().toFixed(1)); };
const ready = () => page.waitForFunction(() => window.__tut && window.__tut.ready);
const plain = (h) => h.replace(/<[^>]+>/g, '');
const holdFor = (h) => Math.max(2.0, plain(h).length / 17);

const say = async (tag, html, extra = 0, minimum) => {
  await ready();
  await page.evaluate(([t, h]) => window.__tut.cap(t, h), [tag, html]);
  await sleep(Math.max(minimum ?? 0, holdFor(html) + extra) * 1000);
};
const ringBox = async (box) => { await ready(); await page.evaluate((b) => window.__tut.ring(b), box); };
const ringEl = async (sel, pad = {}) => {
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error('no box for ' + sel);
  await ringBox({ x: b.x - (pad.l ?? 0), y: b.y - (pad.t ?? 0), w: b.width + (pad.l ?? 0) + (pad.r ?? 0), h: b.height + (pad.t ?? 0) + (pad.b ?? 0) });
  return b;
};
const unring = () => ringBox(null);
const moveTo = async (x, y, wait = 760) => { await ready(); await page.evaluate(([a, b]) => window.__tut.cursor(a, b), [x, y]); await sleep(wait); };
const clickAt = async (x, y) => { await page.evaluate(() => window.__tut.ripple()); await sleep(90); await page.mouse.click(x, y); };
const center = async (sel, dx = 0, dy = 0) => {
  const loc = page.locator(sel).first();
  await loc.waitFor({ state: 'visible', timeout: 30000 });
  const b = await loc.boundingBox();
  return { x: b.x + b.width / 2 + dx, y: b.y + b.height / 2 + dy, b };
};
const clickEl = async (sel, o = {}) => {
  const c = await center(sel, o.dx ?? 0, o.dy ?? 0);
  await moveTo(c.x, c.y, o.wait ?? 760);
  await clickAt(c.x, c.y);
  await sleep(o.after ?? 350);
};
const typeIn = async (sel, text, delay = 85) => {
  await clickEl(sel);
  await page.keyboard.type(text, { delay });
};
const speedStart = async (label) => { timeline._s = now(); await page.evaluate((l) => window.__tut.badge(l), label); };
const speedEnd = async (factor) => { timeline.speeds.push({ start: timeline._s, end: now(), factor }); await page.evaluate(() => window.__tut.badge(null)); };
const waitAnswer = async () => {
  await page.waitForSelector('app-chat .chip[disabled]', { timeout: 25000 }).catch(() => {});
  await page.waitForSelector('app-chat .chip:not([disabled])', { timeout: 120000 });
  await sleep(900);
};
const smoothScrollTo = async (sel, block = 'center') => { await page.evaluate(([s, b]) => document.querySelector(s)?.scrollIntoView({ behavior: 'smooth', block: b }), [sel, block]); await sleep(900); };

const card = async (html, seconds) => { await ready(); await page.evaluate((h) => { window.__tut.hideCap(); window.__tut.ring(null); window.__tut.card(h); }, html); await sleep(seconds * 1000); };
const cardOff = () => page.evaluate(() => window.__tut.card(null));

// ================================================================================ SHORT LAYOUT VIDEO (no AI use): Report and AI mode window layout
const TOK = { report: 'layREP-4k8m2q7x1c5v9b3n6z0a', ai: 'layAI-7d2j5n8w1p4r6t9y3u0e' };
const loadMode = async (token) => {
  await page.goto(CR + '?link=' + token);
  await ready();
  await speedStart('⏩ ubrzano');
  await page.waitForSelector('text=Kontekst repozitorijuma učitan', { timeout: 120000 });
  await sleep(900);
  await speedEnd(3);
};

await page.goto(CR);
await ready();
await card(`<h1>Raspored prozora u aplikaciji</h1>
  <p>Kratko upoznavanje sa platformom za pregled koda</p>
  <div class="chips"><span>Report režim</span><span>AI mode</span></div>`, 3.2);
await cardOff();
mark('video-start');

// ---------------------------------------------------------------- Report
await loadMode(TOK.report);
await say('Report', 'Prvi režim: <b>Report</b>. Pregledate kod uz <b>dokumentaciju projekta</b>', 0, 2.8);

await ringBox({ x: 6, y: 84, w: 306, h: 120 });
await say('Report', '<b>Levo:</b> lista izmenjenih fajlova', 0, 2.2);
await ringBox({ x: 6, y: 676, w: 306, h: 156 });
await say('Report', '<b>Ispod:</b> kratak sažetak Pull Request-a i veza ka punom opisu', 0, 2.6);
await ringEl('button.finish-btn', { l: 4, r: 4, t: 4, b: 4 });
await say('Report', '<b>Na dnu:</b> dugme „Donesi odluku“. Odluku donosite isključivo Vi', 0, 2.8);

await ringBox({ x: 618, y: 140, w: 696, h: 372 });
await say('Report', '<b>U sredini:</b> tehnička dokumentacija projekta podeljena na sekcije', 0, 2.6);
await unring();
await clickEl('.report-view__section-header >> text=Tok izvršavanja transakcije', { wait: 700 });
await say('Report', 'Klikom na naslov sekciju <b>otvarate ili zatvarate</b>', 0, 2.2);
await ringBox({ x: 1360, y: 76, w: 230, h: 34 });
await say('Report', 'Pretraga pronalazi pojam u celoj dokumentaciji', 0, 2.2);
await unring();

await clickEl('text=TransactionApi/HostedServices', { wait: 700, after: 900 });
await ringBox({ x: 326, y: 70, w: 640, h: 300 });
await say('Report', 'Klik na fajl otvara <b>izmene u kodu</b>: crveno je uklonjeno, zeleno je dodato', 0, 3);
await unring();
await ringBox({ x: 974, y: 72, w: 624, h: 820 });
await say('Report', 'Dokumentacija se pomera <b>desno</b> i ostaje pored koda', 0, 2.6);
await unring();
mark('report-end');

// ---------------------------------------------------------------- AI mode
await page.evaluate(() => { sessionStorage.clear(); });
await card(`<h1>AI mode</h1><p>Isti raspored, uz AI asistenta</p>`, 2.2);
await loadMode(TOK.ai);
await cardOff();
await say('AI mode', 'Drugi režim: <b>AI mode</b>. Isti raspored, uz <b>AI asistenta</b>', 0, 2.8);
await ringBox({ x: 1268, y: 710, w: 324, h: 122 });
await say('AI mode', 'Dobijate obaveštenje da pored dokumentacije možete koristiti i AI asistenta', 0, 3);
await unring();
await clickEl('text=U redu', { wait: 700 });

await clickEl('text=TransactionApi/HostedServices', { wait: 700, after: 900 });
await say('AI mode', 'Levo fajlovi, <b>u sredini izmene</b>, desno <b>dokumentacija</b>', 0, 2.8);

await ringEl('.hybrid-chat-fab', { l: 6, r: 6, t: 6, b: 6 });
await say('AI mode', 'Dugme <b>„Pitaj AI asistenta“</b> otvara chat', 0, 2.2);
await unring();
await clickEl('.hybrid-chat-fab', { wait: 700, after: 900 });
await ringBox({ x: 970, y: 490, w: 630, h: 410 });
await say('AI mode', 'Chat se otvara <b>ispod dokumentacije</b>. Pitanje upisujete ili birate ponuđeno', 0, 3.4);
await unring();
await say('AI mode', 'AI asistent objašnjava kod, ali <b>odluku donosite Vi</b>', 0, 2.8);
mark('ai-end');

await card(`<h1>To je to!</h1><p>Pitanja o platformi uputite istraživaču.</p>
  <div class="chips"><span>Report</span><span>AI mode</span></div>`, 3);
mark('video-end');

const videoPath = await page.video().path();
await context.close();
await browser.close();
timeline.video = videoPath;
fs.writeFileSync('timeline.json', JSON.stringify(timeline, null, 1));
console.log('saved', videoPath);
