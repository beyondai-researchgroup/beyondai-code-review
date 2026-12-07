// Dry run, part 2: walks the participant through the steps that need no browser (consent, the three questionnaires, booking of
// Session 1, the intro material, the standalone NASA-TLX) against the REAL servers and prints the mail each step produces.
// Usage: node dry-2-journey.mjs <researchId> <participantId> <stage>
//   stage: consent | questionnaires | booking | material | tlx
import { admin, mails, psql, sleep, linksOf, engineSecret } from './dry-run-helpers.mjs';
const [rid, pid, stage] = [Number(process.argv[2]), process.argv[3], process.argv[4]];
const guid = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${rid} AND "ParticipantId" = '${pid}'`);
const seen = new Set();
const post = (url, body, headers = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.text() }));
const advance = () => post('http://localhost:4312/api/protocol-engine/advance', { participantGuid: guid }, { 'X-Engine-Secret': engineSecret });
async function newMails() {
  await sleep(2500);
  const all = await mails();
  const fresh = all.slice(seen.size);
  all.forEach((_, i) => seen.add(i));
  for (const m of fresh) {
    console.log('\nMAIL |', m.subject);
    console.log('  buttons:', JSON.stringify(linksOf(m.html).filter((l) => !l.url.startsWith('mailto'))));
    const text = m.html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    console.log('  text:', text.slice(0, 700));
  }
  return fresh;
}
const all0 = await mails(); all0.forEach((_, i) => seen.add(i));
const tokenOf = (type) => psql(`SELECT "Token" FROM "SurveyAccessToken" WHERE "ParticipantGuid" = '${guid}' AND "SurveyType" = '${type}'`);
const stepLink = (stepType) => psql(`SELECT l."Token" FROM "ProtocolStepLink" l JOIN "ResearchProtocolStep" s ON s."Id" = l."StepId" WHERE l."ParticipantGuid" = '${guid}' AND s."StepType" = '${stepType}' AND s."ResearchId" = ${rid}`);
const stepRows = () => psql(`SELECT s."StepType"||':'||pp."Status" FROM "ParticipantProtocolStep" pp JOIN "ResearchProtocolStep" s ON s."Id" = pp."StepId" WHERE pp."ParticipantGuid" = '${guid}' ORDER BY s."SortOrder"`).split('\n').join(' ');

if (stage === 'consent') {
  const t = stepLink('CONSENT');
  console.log('consent submit ->', JSON.stringify(await post(`http://localhost:4316/api/link/${t}/submit`, { accepted: true })));
  await newMails();
}
if (stage === 'questionnaires') {
  psql(`INSERT INTO "DemographicResponse" ("ParticipantGuid","Language","Answers") VALUES ('${guid}','sr','{}')`);
  psql(`INSERT INTO "Rei40Result" ("ParticipantId","ParticipantGuid","Language","Answers") VALUES ('${pid}','${guid}','sr','{}')`);
  psql(`INSERT INTO "BigFiveResult" ("ParticipantId","ParticipantGuid","Language","Answers") VALUES ('${pid}','${guid}','sr','{}')`);
  console.log('advance ->', (await advance()).body.slice(0, 200));
  await newMails();
}
if (stage === 'booking') {
  const t = stepLink('SLOT_BOOKING');
  const state = JSON.parse((await post(`http://localhost:4319/api/link/${t}/state`, {})).body);
  console.log('free slots:', state.slots.map((x) => x.date + ' ' + x.time).join(', '));
  const slot = state.slots[state.slots.length - 1]; // the latest of today
  console.log('booking slot', slot.date, slot.time, slot.id);
  const r = await post(`http://localhost:4319/api/link/${t}/book`, { slotId: slot.id });
  console.log('book ->', r.status, r.body.slice(0, 200));
  await newMails();
}
if (stage === 'tlx') {
  psql(`INSERT INTO "TlxResult" ("ParticipantId","ParticipantGuid","SessionId") VALUES ('${pid}','${guid}','Samostalna sesija')`);
  console.log('advance ->', (await advance()).body.slice(0, 200));
  await newMails();
}
if (stage === 'advance') {
  console.log('advance ->', (await advance()).body.slice(0, 200));
  await newMails();
}
console.log('\nsteps:', stepRows());
