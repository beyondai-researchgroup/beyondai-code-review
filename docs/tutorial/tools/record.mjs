// Records the silent tutorial of the Code Review app (AI mode, Hybrid mode, NASA-TLX) with Playwright.
// Overlays (captions, highlight ring, cursor, title cards) are injected into the pages; timings for later speed-ups go to timeline.json.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const NASA = 'C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin';
const { chromium } = createRequire(`${NASA}/package.json`)('playwright');
const OUT = path.resolve('rec');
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

// ---------------------------------------------------------------------------------------------- 0. title card
await page.goto(CR);
await ready();
await card(`<h1>Kako se koristi aplikacija za pregled koda</h1>
  <p>Kratko uputstvo, korak po korak</p>
  <div class="chips"><span>Pristup preko mejla</span><span>AI režim</span><span>Hybrid režim</span><span>Donošenje odluke</span><span>NASA-TLX</span></div>
  <p style="margin-top:38px;font-size:22px">Primer: Pull Request „Refaktorisana metoda ProcessTransactions“</p>`, 4);
mark('video-start');

// ---------------------------------------------------------------------------------------------- 1. access through the e-mail link
const TOKENS = { ai: 'tutAI-9f3k2m7q4x8c1z5b6n0v2a9d', hybrid: 'tutHY-7d2j5n8w1p4r6t9y3u0e5h2k' };
const mailHtml = (heading, text, button) => `
<div style="width:100%;height:100%;text-align:left;background:#dde4e7;display:flex;align-items:center;justify-content:center;font-family:'Segoe UI',Arial,sans-serif">
 <div style="width:1180px;height:690px;margin-top:70px;background:#fff;border-radius:14px;box-shadow:0 18px 60px rgba(0,0,0,.28);overflow:hidden;display:flex;flex-direction:column">
  <div style="background:#eef2f4;border-bottom:1px solid #d3dbe0;padding:12px 20px;display:flex;align-items:center;gap:14px;color:#51606a;font-size:17px">
   <span style="display:flex;gap:7px"><i style="width:12px;height:12px;border-radius:50%;background:#e66;display:block"></i><i style="width:12px;height:12px;border-radius:50%;background:#eb4;display:block"></i><i style="width:12px;height:12px;border-radius:50%;background:#5b5;display:block"></i></span>
   <b style="color:#33414a">Prijemno sanduče</b>
  </div>
  <div style="padding:16px 30px;border-bottom:1px solid #e3e8eb;color:#33414a;font-size:19px;line-height:1.55">
   <div><span style="color:#7b8a94;display:inline-block;width:70px">Od:</span><b>BeyondAI Research Group</b></div>
   <div><span style="color:#7b8a94;display:inline-block;width:70px">Za:</span>Vi</div>
   <div><span style="color:#7b8a94;display:inline-block;width:70px">Naslov:</span><b>Sledeći korak u istraživanju</b></div>
  </div>
  <div style="flex:1;background:#f2f7f4;display:flex;justify-content:center;align-items:flex-start;padding-top:22px">
   <div style="zoom:1.3;width:560px;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #c0dbc9">
    <div style="background:#1a3a28;padding:24px 32px"><span style="color:#fff;font-size:18px;font-weight:700;letter-spacing:.02em">BeyondAI Research Group</span></div>
    <div style="padding:32px">
     <div style="margin:0 0 16px;font-size:22px;font-weight:700;color:#1a2e1a">${heading}</div>
     <div style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#374151">${text}</div>
     <div style="padding:16px;background:#eaf2ec;border-radius:8px;text-align:center"><span id="mail-btn" style="display:inline-block;background:#16a34a;color:#fff;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px">${button}</span></div>
    </div>
   </div>
  </div>
 </div>
</div>`;
// Shows the e-mail, rings its button, "clicks" it and opens the app through the personal link (like the real mail does).
const mailScene = async (token, h, t, btn, captions) => {
  await ready();
  await page.evaluate((html) => { window.__tut.hideCap(); window.__tut.ring(null); window.__tut.card(html); }, mailHtml(h, t, btn));
  await sleep(700);
  await say(captions[0][0], captions[0][1], captions[0][2] ?? 0.4);
  const bb = await page.evaluate(() => { const r = document.getElementById('mail-btn').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await ringBox({ x: bb.x, y: bb.y, w: bb.w, h: bb.h });
  await say(captions[1][0], captions[1][1], captions[1][2] ?? 0, captions[1][3] ?? 2);
  await moveTo(bb.x + bb.w / 2, bb.y + bb.h / 2, 900);
  await page.evaluate(() => window.__tut.ripple());
  await sleep(450);
  await unring();
  await page.evaluate(() => window.__tut.hideCursor());
  await page.goto(CR + '?link=' + token);
  await ready();
};

await mailScene(TOKENS.ai, 'Vaša sesija je spremna', 'Kliknite na dugme ispod da otvorite aplikaciju za pregled koda.', 'Otvori aplikaciju', [
  ['Pristup', 'Pristup aplikaciji: <b>istraživač Vam šalje link na mejl</b>. ID ne unosite.', 0.5],
  ['Pristup', 'Kliknite na <b>dugme u mejlu</b>: aplikacija se otvara u pregledaču', -0.3, 2.2],
]);
await say('Pristup', 'Aplikacija učitava Pull Request iz repozitorijuma…', -1.5, 0.8);
await speedStart('⏩ ubrzano');
await page.waitForSelector('text=Kontekst repozitorijuma učitan', { timeout: 90000 });
await sleep(900);
await speedEnd(3);

// ---------------------------------------------------------------------------------------------- 2. AI mode
await say('AI režim', 'Režim rada (AI ili Hybrid) <b>određuje istraživač</b>. Ovde su prikazana oba.', 0.2);
await say('AI režim', 'U <b>AI režimu</b> kod pregledate uz pomoć AI asistenta', 0.4);

const left = await page.locator('app-file-list').first().boundingBox();
await ringBox({ x: left.x + 8, y: left.y + 80, w: left.width - 20, h: 62 });
await say('AI režim', '<b>Levo:</b> lista izmenjenih fajlova', 0.6);

await ringBox({ x: left.x + 8, y: 678, w: left.width - 20, h: 160 });
await say('AI režim', '<b>Ispod:</b> kratak sažetak Pull Request-a', 0.6);

await unring();
await clickEl('text=Prikaži ceo opis');
await say('AI režim', '„Prikaži ceo opis“ otvara <b>pun opis</b> koji je napisao autor', 1);

await clickEl('text=TransactionApi/HostedServices');
await sleep(500);
const rows = await page.locator('.diff-body .line').evaluateAll((els) => els.map((e) => ({ cls: e.className, r: e.getBoundingClientRect().toJSON() })));
const changed = rows.filter((r) => /added|removed|del|add/i.test(r.cls) && r.r.height > 0);
if (changed.length) {
  const y1 = Math.min(...changed.map((c) => c.r.y)); const y2 = Math.max(...changed.map((c) => c.r.y + c.r.height));
  await ringBox({ x: 326, y: y1 - 4, w: 636, h: y2 - y1 + 8 });
}
await say('AI režim', 'Klikom na fajl vidite izmene: <b>crveno</b> je uklonjeno, <b>zeleno</b> je dodato', 1.2);
await unring();

await ringBox({ x: 972, y: 706, w: 622, h: 86 });
await say('AI režim', '<b>Desno:</b> AI asistent. Možete kliknuti na ponuđeno pitanje…', 0.8);
await unring();

// select the added line
const addedLine = page.locator('.diff-body .line', { hasText: 'HttpClientFactory.CreateClient("WalletApi").Post' }).first();
const lb = await addedLine.boundingBox();
await say('AI režim', '…ili <b>izaberite deo koda mišem</b>', 0.3, 2.2);
await moveTo(lb.x + 148, lb.y + lb.height / 2);
await page.mouse.move(lb.x + 148, lb.y + lb.height / 2);
await page.mouse.down();
for (let i = 1; i <= 14; i++) {
  const x = lb.x + 148 + ((940 - lb.x - 148) * i) / 14;
  await page.mouse.move(x, lb.y + lb.height / 2);
  await page.evaluate((px) => window.__tut.cursor(px, document.querySelector('#tut-cursor') ? parseFloat(document.querySelector('#tut-cursor').style.top) : 0, true), x);
  await sleep(45);
}
await page.mouse.up();
await sleep(700);
const popup = page.locator('.quote-popup').first();
const pb = await popup.boundingBox();
await ringBox({ x: pb.x, y: pb.y, w: pb.width, h: pb.height });
await say('AI režim', 'Kliknite <b>„Citiraj u chat“</b>: izabrani kod se prebacuje u polje za pitanje', 1);
await unring();
await clickEl('.quote-popup');
await sleep(500);

await say('AI režim', 'Dopišite pitanje i kliknite <b>„Pošalji“</b>', -0.5, 2);
await clickEl('app-chat textarea', { dy: -4 });
await page.keyboard.press('Control+End');
await page.keyboard.type('Šta radi ova linija? Odgovori kratko.', { delay: 55 });
await sleep(500);
await ringEl('button.send-btn', { l: 4, r: 4, t: 4, b: 4 });
await clickEl('button.send-btn');
await unring();
await say('AI režim', 'AI asistent odgovara u chat-u', -1.2, 1.2);
await speedStart('⏩ ubrzano 4×');
await waitAnswer();
await speedEnd(4);
await say('AI režim', 'Možete postaviti <b>dodatna pitanja</b>. AI objašnjava, ali <b>odluku donosite Vi</b>', 1.4);
mark('ai-end');

// ---------------------------------------------------------------------------------------------- 3. Hybrid mode
await say('Hybrid režim', 'Sada <b>Hybrid režim</b>: dokumentacija projekta <b>i</b> AI asistent', 0.6);
await page.evaluate(() => { sessionStorage.clear(); localStorage.removeItem('theme'); });
await mailScene(TOKENS.hybrid, 'Vaša sesija je spremna', 'Kliknite na dugme ispod da otvorite aplikaciju za pregled koda.', 'Otvori aplikaciju', [
  ['Hybrid režim', 'Pristup je isti: <b>link iz mejla</b> otvara aplikaciju u režimu koji je istraživač odredio', 0.2],
  ['Hybrid režim', 'Kliknite na dugme u mejlu', 0, 1.6],
]);
await speedStart('⏩ ubrzano');
await page.waitForSelector('text=Kontekst repozitorijuma učitan', { timeout: 90000 });
await sleep(1500);
await speedEnd(3);

await say('Hybrid režim', 'Dobijate <b>obaveštenje</b>: pored dokumentacije možete koristiti i AI asistenta', 0.6);
await clickEl('text=U redu');

const h1 = await page.locator('.report-view__section-header').nth(0).boundingBox();
const h6 = await page.locator('.report-view__section-header').nth(5).boundingBox();
await ringBox({ x: h1.x - 6, y: h1.y - 6, w: h1.width + 12, h: h6.y + h6.height - h1.y + 12 });
await say('Hybrid režim', '<b>U sredini:</b> tehnička dokumentacija projekta, podeljena na sekcije', 0.8);
await unring();
await clickEl('.report-view__section-header >> text=Tok izvršavanja transakcije');
await say('Hybrid režim', 'Klikom na naslov sekciju <b>otvarate ili zatvarate</b>', 1.4);
await page.evaluate(() => document.querySelector('.report-view__section-header[aria-expanded="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
await sleep(1200);

await clickEl('text=TransactionApi/HostedServices');
await sleep(600);
await say('Hybrid režim', 'Klik na fajl prikazuje <b>izmene u kodu</b>; dokumentacija ostaje pored', 0.6);

await ringEl('.hybrid-chat-fab', { l: 6, r: 6, t: 6, b: 6 });
await say('Hybrid režim', 'Dugme <b>„Pitaj AI asistenta“</b> otvara chat ispod dokumentacije', 0, 2);
await unring();
await clickEl('.hybrid-chat-fab');
await sleep(600);
await clickEl('app-chat .chip >> text=Objasni šta radi ovaj PR ukratko');
await say('Hybrid režim', 'AI odgovara na izabrano pitanje', -1.2, 1);
await speedStart('⏩ ubrzano 4×');
await waitAnswer();
await speedEnd(4);
await say('Hybrid režim', 'Dokumentaciju i AI asistenta možete <b>koristiti paralelno</b>', 0.8);
mark('hybrid-end');

// ---------------------------------------------------------------------------------------------- 4. decision
await ringEl('button.finish-btn', { l: 6, r: 6, t: 6, b: 6 });
await say('Odluka', 'Kada završite pregled, kliknite <b>„Donesi odluku“</b>', 0.4);
await unring();
await clickEl('button.finish-btn');
await sleep(500);
await say('Odluka', 'Upišite <b>komentar</b> o Pull Request-u', 0.2);
await typeIn('textarea.modal-textarea', 'Izmena je ispravna: ponašanje metode se ne menja.', 45);
await sleep(500);
const accept = await page.locator('button.modal-btn--accept').boundingBox();
const reject = await page.locator('button.modal-btn--reject').boundingBox();
await ringBox({ x: accept.x, y: accept.y, w: reject.x + reject.width - accept.x, h: accept.height });
await say('Odluka', 'Izaberite <b>„Prihvati“</b> ili <b>„Odbaci“</b> (odluka je Vaša)', 0.6);
await unring();
await clickEl('button.modal-btn--accept');
await speedStart('⏩ ubrzano');
await page.waitForSelector('text=Nastavi', { timeout: 60000 });
await sleep(400);
await speedEnd(3);
await say('Odluka', 'Odluka je sačuvana. Kliknite <b>„Nastavi“</b>', 0.5);
mark('decision-end');

// ---------------------------------------------------------------------------------------------- 5. NASA-TLX
await clickEl('button:has-text("Nastavi")');
await page.waitForURL('**/instructions', { timeout: 60000 });
await ready();
await sleep(600);
await say('NASA-TLX', '<b>NASA-TLX</b> meri koliko Vam je zadatak bio <b>mentalno opterećujući</b>. Pročitajte uputstvo.', 1.2);
await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }));
await sleep(1600);
await clickEl('text=Dalje - Ocenjivanje skala');
await page.waitForURL('**/scales');
await ready();
await sleep(700);

await say('NASA-TLX', '<b>1. korak:</b> za svaku od 6 skala pomerite klizač na ocenu koja opisuje Vaše iskustvo', 0.6);
const sliders = page.locator('input.tlx-slider');
const vals = [62, 10, 38, 72, 48, 26];
for (let i = 0; i < 6; i++) {
  const s = sliders.nth(i);
  await s.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await sleep(650);
  const b = await s.boundingBox();
  const x = b.x + b.width * vals[i] / 100; const y = b.y + b.height / 2;
  await moveTo(b.x + 30, y, 420);
  await page.mouse.move(b.x + 30, y);
  await page.evaluate(() => window.__tut.ripple());
  await page.mouse.down();
  await moveTo(x, y, 520);
  await page.mouse.move(x, y, { steps: 8 });
  await page.mouse.up();
  await sleep(220);
}
await say('NASA-TLX', 'Kada ocenite svih 6 skala, kliknite <b>„Dalje“</b>', 0.2);
await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }));
await sleep(1100);
await clickEl('text=Dalje - Poređenje faktora');
await page.waitForURL('**/comparisons');
await ready();
await sleep(700);

await say('NASA-TLX', '<b>2. korak:</b> u svakom paru izaberite faktor koji je <b>više uticao</b> na Vaše opterećenje', 0.6);
const panel = () => page.locator('button.choice-panel');
for (let i = 0; i < 2; i++) {
  const p = panel().nth(i === 0 ? 0 : 1);
  await clickEl('button.choice-panel >> nth=' + (i === 0 ? 0 : 1), { wait: 600, after: 450 });
}
await say('NASA-TLX', 'Ukupno ima <b>15 parova</b>. Ponavljate isti postupak.', 0, 1.2);
await page.evaluate(() => window.__tut.hideCursor());
for (let i = 2; i < 14; i++) {
  await page.locator('button.choice-panel').nth(i % 2).click();
  await sleep(220);
}
await sleep(500);
const lastPanels = await page.locator('button.choice-panel').first().boundingBox();
await ringBox({ x: lastPanels.x - 6, y: lastPanels.y - 6, w: 800 + 12, h: lastPanels.height + 12 });
await say('NASA-TLX', 'Poslednji par (15/15). Posle njega je <b>NASA-TLX završen</b>', 0.8);
await unring();
mark('tlx-end');

// ---------------------------------------------------------------------------------------------- 6. outro
await card(`<h1>To je to!</h1><p>Pitanja o aplikaciji uputite istraživaču.</p>
  <div class="chips"><span>Link iz mejla</span><span>Pregled koda</span><span>Odluka</span><span>NASA-TLX</span></div>`, 3.5);
mark('video-end');

const videoPath = await page.video().path();
await context.close();
await browser.close();
timeline.video = videoPath;
fs.writeFileSync('timeline.json', JSON.stringify(timeline, null, 1));
console.log('saved', videoPath);
