// Dry run of the new structure (booking right after consent; intro + NASA-TLX + optional questionnaires in one mail; prerequisites gate).
// Usage: node dry-6-flow.mjs <researchId> <participantId>   (admin API on the fake mail relay, see README)
import { admin, mails, psql, sleep, linksOf, engineSecret } from './dry-run-helpers.mjs';
const [rid, pid] = [Number(process.argv[2]), process.argv[3]];
let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { (cond ? ok++ : bad++); console.log(cond ? 'PASS' : 'FAIL', name, extra); };
const post = (url, body, headers = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.text() }));
const guid = () => psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${rid} AND "ParticipantId" = '${pid}'`);
const advance = () => post('http://localhost:4312/api/protocol-engine/advance', { participantGuid: guid() }, { 'X-Engine-Secret': engineSecret });
const rows = () => psql(`SELECT s."StepType"||':'||pp."Status" FROM "ParticipantProtocolStep" pp JOIN "ResearchProtocolStep" s ON s."Id" = pp."StepId" WHERE pp."ParticipantGuid" = '${guid()}' ORDER BY s."SortOrder"`).split('\n').join(' ');
const stepLink = (type) => psql(`SELECT l."Token" FROM "ProtocolStepLink" l JOIN "ResearchProtocolStep" s ON s."Id" = l."StepId" WHERE l."ParticipantGuid" = '${guid()}' AND s."StepType" = '${type}' AND s."ResearchId" = ${rid} ORDER BY s."SortOrder" LIMIT 1`);
let seen = (await mails()).length;
const fresh = async () => { await sleep(2500); const all = await mails(); const f = all.slice(seen); seen = all.length; return f; };
const text = (m) => m.html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

console.log('start', JSON.stringify((await admin('POST', `/protocol-progress/${rid}/participants/${pid}/start`)).json));
let f = await fresh();
check('1 consent mail only', f.length === 1 && /pristanak/i.test(f[0].subject), f.map((m) => m.subject).join('|'));
console.log('consent submit', (await post(`http://localhost:4316/api/link/${stepLink('CONSENT')}/submit`, { accepted: true })).status);
f = await fresh();
check('2 booking mail right after consent', f.length === 1 && /termin/i.test(f[0].subject), f.map((m) => m.subject).join('|'));

const bt = stepLink('SLOT_BOOKING');
const st = JSON.parse((await post(`http://localhost:4319/api/link/${bt}/state`, {})).body);
const slot = st.slots[st.slots.length - 1];
const bk = await post(`http://localhost:4319/api/link/${bt}/book`, { slotId: slot.id });
check('3 booked session 1', bk.status === 201, bk.status + ' ' + slot.time);
f = await fresh();
const confirm = f.find((m) => /Potvrda/i.test(m.subject));
const bundle = f.find((m) => /korak/i.test(m.subject) && !/Potvrda/i.test(m.subject));
check('4 confirmation + one bundle mail', !!confirm && !!bundle && f.length === 2, f.map((m) => m.subject).join('|'));
if (bundle) {
  const btns = linksOf(bundle.html).filter((l) => !l.url.startsWith('mailto'));
  console.log('BUNDLE BUTTONS:', JSON.stringify(btns.map((b) => b.label)));
  console.log('BUNDLE TEXT:', text(bundle).slice(0, 900));
  check('5 five buttons: intro, nasa, 3 questionnaires', btns.length === 5, String(btns.length));
  check('6 no video/pdf extra buttons', !btns.some((b) => /video|PDF/i.test(b.label)));
  check('7 no instrument names', !/REI|Big Five/i.test(text(bundle)));
  require_ok: {
    const fs = await import('node:fs'); fs.writeFileSync(process.env.OUT_HTML ?? 'bundle-mail.html', bundle.html);
  }
}
console.log('steps:', rows());

// prerequisites gate: nothing done yet except consent + booking
let open = await admin('POST', `/protocol-progress/${rid}/participants/${pid}/review-sessions/4/open`);
check('8 session cannot open before prerequisites (409)', open.status === 409, open.status + ' ' + JSON.stringify(open.json));

// the intro material is viewed, NASA-TLX done -> Code Review mail goes out; questionnaires are still missing
const mt = stepLink('MATERIAL');
const sub = await post(`http://localhost:4316/api/link/${mt}/submit`, { confirmed: true, watchedSeconds: 200, videoEnded: true, pdfOpened: true });
console.log('material submit', sub.status, sub.body.slice(0, 80));
psql(`INSERT INTO "TlxResult" ("ParticipantId","ParticipantGuid","SessionId") VALUES ('${pid}','${guid()}','Samostalna sesija')`);
console.log('advance', (await advance()).body.slice(0, 120));
f = await fresh();
check('9 code review link mail sent after NASA-TLX even though questionnaires are open', f.some((m) => /zadatk/i.test(m.subject)), f.map((m) => m.subject).join('|'));
console.log('steps:', rows());
open = await admin('POST', `/protocol-progress/${rid}/participants/${pid}/review-sessions/4/open`);
check('10 session still cannot open: questionnaires missing', open.status === 409 && open.json.error === 'PREREQUISITES_MISSING' && (open.json.missing ?? []).length === 3, JSON.stringify(open.json));

// questionnaires done -> can open
psql(`INSERT INTO "DemographicResponse" ("ParticipantGuid","Language","Answers") VALUES ('${guid()}','sr','{}')`);
psql(`INSERT INTO "Rei40Result" ("ParticipantId","ParticipantGuid","Language","Answers") VALUES ('${pid}','${guid()}','sr','{}')`);
psql(`INSERT INTO "BigFiveResult" ("ParticipantId","ParticipantGuid","Language","Answers") VALUES ('${pid}','${guid()}','sr','{}')`);
await advance();
open = await admin('POST', `/protocol-progress/${rid}/participants/${pid}/review-sessions/4/open`);
check('11 session opens once everything is done', open.status === 200, open.status + ' ' + JSON.stringify(open.json));
console.log('steps:', rows());
console.log(`\n${ok} passed, ${bad} failed`);
