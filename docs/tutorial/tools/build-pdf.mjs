// Builds the PDF that accompanies the tutorial video: A4, Serbian, one section per step, screenshots from shots/ (made by shots.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const NASA = 'C:/Users/Andrej/Documents/Nasa-TLX-FullImplementation-AndrejKatin';
const { chromium } = createRequire(`${NASA}/package.json`)('playwright');
const ffmpeg = createRequire(import.meta.url)('ffmpeg-static');
const out = process.argv[2] || 'code-review-tutorial.pdf';

const img = (name) => {
  const src = path.resolve('shots', name + '.png');
  const jpg = path.resolve('shots', name + '.jpg');
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', src, '-q:v', '3', jpg]);
  return 'data:image/jpeg;base64,' + fs.readFileSync(jpg).toString('base64');
};
const fig = (name, caption, cls = "") => `<figure class="${cls}"><img src="${img(name)}" alt=""><figcaption>${caption}</figcaption></figure>`;

const css = `
:root{--ink:#17251d;--muted:#55645b;--line:#cfe0d5;--green:#16a34a;--deep:#1a3a28;--soft:#eef5f0;--amber:#f4b942}
*{box-sizing:border-box}
body{margin:0;font-family:"Segoe UI",Arial,sans-serif;color:var(--ink);font-size:11.5pt;line-height:1.5}
h1{font-size:25pt;line-height:1.15;margin:0 0 6px;color:var(--deep);text-wrap:balance}
.lead{font-size:12.5pt;color:var(--muted);margin:0 0 18px}
.band{background:var(--deep);color:#fff;border-radius:10px;padding:18px 22px;margin:0 0 22px}
.band p{margin:0;font-size:12pt;color:#d9eadf}
.band b{color:var(--amber)}
h2{font-size:15.5pt;color:var(--deep);margin:0 0 8px;display:flex;align-items:center;gap:11px;break-after:avoid}
h2 .n{flex:none;width:30px;height:30px;border-radius:50%;background:var(--green);color:#fff;font-size:13pt;font-weight:700;display:flex;align-items:center;justify-content:center}
section{margin:0 0 20px}
p{margin:0 0 8px;break-after:avoid}
.box{border:1px solid var(--line);background:var(--soft);border-radius:10px;padding:13px 17px;margin:0 0 18px}
.box h3{margin:0 0 6px;font-size:12pt;color:var(--deep)}
.box ul{margin:0;padding-left:20px}
.box li{margin:0 0 4px}
ol.flow{margin:0 0 8px;padding-left:22px;break-after:avoid;break-inside:avoid}
ol.flow li{margin:0 0 3px}
figure{margin:8px auto 14px;width:88%;break-inside:avoid;break-before:avoid}
figure.sm{width:68%}
figure img{width:100%;display:block;border:1px solid var(--line);border-radius:8px}
figcaption{font-size:9.6pt;color:var(--muted);margin-top:5px}
.tip{border-left:4px solid var(--amber);background:#fff8e6;padding:9px 14px;margin:8px 0 12px;border-radius:0 8px 8px 0;break-inside:avoid}
.btn{font:600 10.5pt "Segoe UI",Arial,sans-serif;background:#e6f4ea;border:1px solid #b9dcc4;border-radius:5px;padding:0 6px;white-space:nowrap}
.foot{margin:8px 0 0;color:var(--muted);font-size:10pt}
`;

const html = `<!doctype html><html lang="sr"><head><meta charset="utf-8"><title>Uputstvo za aplikaciju za pregled koda</title><style>${css}</style></head><body>

<h1>Kako se koristi aplikacija za pregled koda</h1>
<p class="lead">Uputstvo uz video tutorijal. Prikazuje korake od otvaranja linka do završetka upitnika NASA-TLX.</p>

<div class="band"><p>Pregledate <b>Pull Request</b>: predlog izmene koda. Aplikacija Vam pomaže da razumete šta je izmenjeno, a <b>odluku o Pull Request-u donosite isključivo Vi</b>. Kao primer je uzet Pull Request sa samo jednom izmenjenom linijom.</p></div>

<div class="box"><h3>Šta Vam je potrebno</h3>
<ul>
<li><b>Link iz mejla</b> koji Vam je poslao istraživač. ID učesnika ne unosite.</li>
<li>Računar sa savremenim internet pregledačem.</li>
</ul></div>

<div class="box"><h3>Koraci</h3>
<ol class="flow">
<li>Pristup aplikaciji preko linka iz mejla</li>
<li>Pregled koda uz AI asistenta (AI režim)</li>
<li>Pregled koda uz dokumentaciju i AI asistenta (Hybrid režim)</li>
<li>Donošenje odluke</li>
<li>Procena opterećenja (NASA-TLX)</li>
</ol>
<p class="foot">Radite u jednom režimu, AI ili Hybrid. Režim određuje istraživač. Ovde su prikazana oba da biste znali šta Vas očekuje.</p></div>

<section>
<h2><span class="n">1</span>Pristup aplikaciji</h2>
<p>Istraživač Vam šalje <b>link na mejl</b>. Kliknite na dugme u mejlu (na primer <span class="btn">Otvori aplikaciju</span>). Aplikacija se otvara u pregledaču i sama učitava Pull Request, što može potrajati nekoliko trenutaka.</p>
${fig('mail-1', 'Dugme u mejlu otvara aplikaciju. Prijava ID-jem nije potrebna.', 'sm')}
</section>

<section>
<h2><span class="n">2</span>AI režim: pregled koda uz AI asistenta</h2>
<p><b>Levo</b> je lista izmenjenih fajlova, a ispod nje kratak sažetak Pull Request-a.</p>
${fig('ai-files', 'Lista izmenjenih fajlova (uokvirena) i sažetak Pull Request-a levo, AI asistent desno.')}
<p><span class="btn">Prikaži ceo opis</span> otvara pun opis koji je napisao autor izmene.</p>
${fig('ai-fullopis', 'Pun opis Pull Request-a u srednjem delu ekrana.')}
<p>Klikom na fajl vidite izmene: <b>crveno</b> je uklonjeno, <b>zeleno</b> je dodato.</p>
${fig('ai-diff', 'Izmenjene linije koda (uokvirene): crveno uklonjeno, zeleno dodato.')}
<p><b>Pitanja AI asistentu</b> možete postaviti na dva načina: klikom na ponuđeno pitanje ili tako što mišem izaberete deo koda.</p>
<ol class="flow">
<li>Izaberite deo koda mišem, pa kliknite <span class="btn">Citiraj u chat</span>. Izabrani kod se prebacuje u polje za pitanje.</li>
<li>Dopišite pitanje i kliknite <span class="btn">Pošalji</span>.</li>
<li>AI asistent odgovara u chat-u. Možete postaviti i dodatna pitanja.</li>
</ol>
${fig('ai-quote', 'Izabrani kod i dugme „Citiraj u chat“.')}
${fig('ai-answer', 'Odgovor AI asistenta. Asistent objašnjava kod, ali odluku donosite Vi.')}
</section>

<section>
<h2><span class="n">3</span>Hybrid režim: dokumentacija i AI asistent</h2>
<p>U ovom režimu pored dokumentacije možete koristiti i AI asistenta. Pri otvaranju dobijate obaveštenje o tome.</p>
${fig('hy-notice', 'Obaveštenje (potvrdite sa „U redu“) i dugme „Pitaj AI asistenta“ u donjem desnom uglu.')}
<p><b>U sredini</b> je tehnička dokumentacija projekta, podeljena na sekcije. Klikom na naslov sekciju otvarate ili zatvarate. Klik na fajl levo prikazuje izmene u kodu, a dokumentacija ostaje pored.</p>
${fig('hy-docs', 'Sekcije dokumentacije (uokvirene). Klikom na naslov sekcija se otvara.')}
<p>Dugme <span class="btn">Pitaj AI asistenta</span> otvara chat ispod dokumentacije. Dokumentaciju i AI asistenta možete koristiti paralelno.</p>
${fig('hy-answer', 'Chat sa AI asistentom otvoren ispod dokumentacije, pored izmena u kodu.')}
</section>

<section>
<h2><span class="n">4</span>Donošenje odluke</h2>
<p>Kada završite pregled, kliknite <span class="btn">Donesi odluku</span> (dugme je u dnu leve strane). U prozoru koji se otvara:</p>
<ol class="flow">
<li>upišite <b>komentar</b> o Pull Request-u,</li>
<li>izaberite <span class="btn">Prihvati</span> ili <span class="btn">Odbaci</span>. Odluka je Vaša.</li>
</ol>
${fig('dec-modal', 'Prozor za odluku: komentar i izbor „Prihvati“ ili „Odbaci“.')}
<p>Zatim se prikazuje potvrda da je odluka sačuvana. Kliknite <span class="btn">Nastavi na procenu opterećenja</span>. Posle procene opterećenja sledi još kratak upitnik o sesiji.</p>
${fig('dec-saved', 'Potvrda da je odluka sačuvana i nastavak na NASA-TLX.')}
</section>

<section>
<h2><span class="n">5</span>Procena opterećenja (NASA-TLX)</h2>
<p><b>NASA-TLX</b> meri koliko Vam je zadatak bio mentalno opterećujući. Pročitajte uputstvo, pa pređite na ocenjivanje.</p>
${fig('tlx-instr', 'Uputstvo za NASA-TLX.')}
<p><b>1. deo:</b> za svaku od 6 skala (mentalni zahtev, fizički zahtev, vremenski pritisak, performansa, napor, frustracija) pomerite klizač na ocenu koja najbolje opisuje Vaše iskustvo. Kada ocenite svih 6 skala, kliknite <span class="btn">Dalje</span>.</p>
${fig('tlx-scales-empty', 'Skale za ocenjivanje: klizač pomerate na željenu ocenu.')}
<p><b>2. deo:</b> u svakom od <b>15 parova</b> izaberite faktor koji je više uticao na Vaše opterećenje. Posle poslednjeg para NASA-TLX je završen.</p>
${fig('tlx-compare', 'Poređenje faktora: izaberite jedan od dva ponuđena (par 1 od 15).')}
<div class="tip"><b>Važno.</b> AI asistent objašnjava kod, ali ne odlučuje umesto Vas. Ako se link ne otvara ili aplikacija prikaže grešku, javite se istraživaču.</div>
</section>

</body></html>`;

fs.writeFileSync('tutorial-pdf.html', html);
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
await page.pdf({
  path: out, format: 'A4', printBackground: true, margin: { top: '15mm', bottom: '17mm', left: '16mm', right: '16mm' },
  displayHeaderFooter: true, headerTemplate: '<span></span>',
  footerTemplate: '<div style="width:100%;font:9px Segoe UI,Arial,sans-serif;color:#667;padding:0 16mm;display:flex;justify-content:space-between"><span>Uputstvo za aplikaciju za pregled koda</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
});
await browser.close();
console.log('saved', out);
