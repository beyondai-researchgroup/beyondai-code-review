// API-level check of the post-demo changes against the REAL local servers (admin 4312 with the fake mail relay, forms 4316, Code Review 5000,
// NASA-TLX 4000). Uses throwaway participants qa01 / qa02 of research 343 and deletes them at the end. Does not touch demo01.
//   node post-demo-test.mjs [researchId]
import { admin, mails, psql, sleep, engineSecret, purgeParticipant } from './dry-run-helpers.mjs';

const RID = Number(process.argv[2] ?? 343);
let fails = 0;
const ok = (cond, label, extra = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra ? ' | ' + extra : '')); if (!cond) fails++; };
const post = async (url, body, headers = {}) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, json: j }; };
const get = async (url) => { const r = await fetch(url); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, json: j }; };
const guidOf = (pid) => psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = '${pid}'`);
const rows = (guid) => psql(`SELECT s."StepType"||':'||pp."Status" FROM "ParticipantProtocolStep" pp JOIN "ResearchProtocolStep" s ON s."Id" = pp."StepId" WHERE pp."ParticipantGuid" = '${guid}' ORDER BY s."SortOrder"`).split('\n').filter(Boolean).join(' ');

// clean start
for (const pid of ['qa01', 'qa02']) purgeParticipant(RID, pid);
await fetch('http://localhost:4399/messages', { method: 'DELETE' });

const imp = await admin('POST', '/participants/import', { researchId: RID, participants: [
  { participantId: 'qa01', email: 'qa01@example.test', language: 'sr', group: 'Demo' },
  { participantId: 'qa02', email: 'qa02@example.test', language: 'sr', group: 'Demo' },
], tasks: [] });
ok(imp.status === 200 || imp.status === 201, 'import qa01/qa02', JSON.stringify(imp.json).slice(0, 120));
const g1 = guidOf('qa01'), g2 = guidOf('qa02');

// ---- 6. decline consent ------------------------------------------------------------------------------------------------------------------
let st = await admin('POST', `/protocol-progress/${RID}/participants/qa02/start`, {});
ok(st.status === 200, 'qa02 started', JSON.stringify(st.json).slice(0, 100));
await sleep(2500);
let m = await mails();
ok(m.length === 1 && /pristanak|consent/i.test(m[0].subject), 'qa02: exactly one mail, the consent one', m.map((x) => x.subject).join(' / '));
const consent2 = psql(`SELECT l."Token" FROM "ProtocolStepLink" l JOIN "ResearchProtocolStep" s ON s."Id" = l."StepId" WHERE l."ParticipantGuid" = '${g2}' AND s."StepType" = 'CONSENT'`);
const lnk = await get(`http://localhost:4316/api/link/${consent2}`);
ok(lnk.status === 200 && lnk.json.stepType === 'CONSENT', 'consent link resolves');
const dec = await post(`http://localhost:4316/api/link/${consent2}/submit`, { declined: true, lang: 'sr' });
ok(dec.status === 201 && dec.json.declined === true, 'decline accepted', JSON.stringify(dec.json));
ok(psql(`SELECT "ConsentGivenAt" IS NULL AND "ExcludedAt" IS NOT NULL AND "ExclusionReason" = 'CONSENT_DECLINED' FROM "Participant" WHERE "Guid" = '${g2}'`) === 't', 'declined: no consent stored, excluded with CONSENT_DECLINED');
ok(!rows(g2).includes('CONSENT:COMPLETED'), 'declined: consent step NOT completed', rows(g2));
const again = await get(`http://localhost:4316/api/link/${consent2}`);
ok(again.status === 409 && again.json.error === 'DECLINED', 'reopening the link shows DECLINED', JSON.stringify(again.json));
const adv = await post('http://localhost:4312/api/protocol-engine/advance', { participantGuid: g2 }, { 'X-Engine-Secret': engineSecret });
ok(adv.json.reason === 'EXCLUDED', 'engine does not advance a declined participant', JSON.stringify(adv.json));
await sleep(1500);
ok((await mails()).length === 1, 'no further mail for the declined participant');
const tl2 = await admin('GET', `/protocol-progress/${RID}/participants/qa02`);
ok(tl2.json.excluded === true && tl2.json.exclusionReason === 'CONSENT_DECLINED', 'admin timeline shows the exclusion reason');

// ---- 3. portal: two mails only -------------------------------------------------------------------------------------------------------
await fetch('http://localhost:4399/messages', { method: 'DELETE' });
st = await admin('POST', `/protocol-progress/${RID}/participants/qa01/start`, {});
await sleep(2500);
m = await mails();
ok(m.length === 1, 'qa01: consent mail only', m.map((x) => x.subject).join(' / '));
const consent1 = psql(`SELECT l."Token" FROM "ProtocolStepLink" l JOIN "ResearchProtocolStep" s ON s."Id" = l."StepId" WHERE l."ParticipantGuid" = '${g1}' AND s."StepType" = 'CONSENT'`);
const c1 = await get(`http://localhost:4316/api/link/${consent1}`);
ok(c1.json.portalToken === null, 'consent link has no portal token yet');
const acc = await post(`http://localhost:4316/api/link/${consent1}/submit`, { accepted: true, lang: 'sr' });
ok(acc.status === 201, 'consent accepted');
await sleep(3500);
m = await mails();
ok(m.length === 2, 'after consent exactly ONE more mail (2 in total)', m.map((x) => x.subject).join(' / '));
const portalMail = m[1];
const portalHref = portalMail ? (portalMail.html.match(/href="([^"]*\/p\/[^"]+)"/) ?? [])[1] : null;
ok(!!portalHref, 'portal mail has a button to /p/<token>', portalHref ?? '');
ok(portalMail && !/REI|Big ?Five|NASA|baseline/i.test(portalMail.html.replace(/<style[\s\S]*?<\/style>/g, '')), 'portal mail names no instrument');
ok(/Hvala|Thank/.test(portalMail?.html ?? ''), 'portal mail text');
const ptoken = portalHref?.split('/p/')[1];
ok(rows(g1).startsWith('CONSENT:COMPLETED SLOT_BOOKING:SENT'), 'booking of session 1 is available without a mail', rows(g1));

let portal = await get(`http://localhost:4316/api/portal/${ptoken}`);
ok(portal.status === 200 && portal.json.items.length === 7, 'portal lists the 7 items', portal.json.items?.map((i) => `${i.title}[${i.state}]`).join(', '));
const titles = (portal.json.items ?? []).map((i) => i.title);
ok(titles.includes('Eksperimentalne sesije') && !titles.some((t) => /baseline|intro|sesija 2|Sesija 1/i.test(t)), 'sessions are ONE item, nothing split', titles.join(' | '));
ok(portal.json.items[0].state === 'DONE' && portal.json.items[1].state === 'AVAILABLE' && portal.json.items[1].canOpen, 'consent done, booking next and clickable');
ok(portal.json.items.find((i) => i.kind === 'sessions').state === 'LOCKED', 'sessions locked until their turn');
const bookItem = portal.json.items[1];
const open1 = await post(`http://localhost:4316/api/portal/${ptoken}/steps/${bookItem.stepId}/open`, {});
ok(open1.status === 200 && /\/link\//.test(open1.json.url), 'open booking item gives its link', open1.json.url);
const open1b = await post(`http://localhost:4316/api/portal/${ptoken}/steps/${bookItem.stepId}/open`, {});
ok(open1b.json.url === open1.json.url, 'opening again reuses the same live link (no token rotation)');
const openLocked = await post(`http://localhost:4316/api/portal/${ptoken}/steps/${portal.json.items.find((i) => i.kind === 'sessions').stepId}/open`, {});
ok(openLocked.status === 409, 'a locked / session item cannot be opened');

// book session 1 (a free slot) -> the three optional steps and the lab step become available, still no mails
const slot = psql(`SELECT bs."Id" FROM "BookingSlot" bs JOIN "ResearchProtocolStep" s ON s."Id" = bs."StepId" WHERE s."ResearchId" = ${RID} AND (s."Config"->>'afterReviewSession') IS NULL AND bs."BookedCount" < bs."Capacity" ORDER BY bs."SlotDate", bs."StartTime" LIMIT 1`);
const stepBook = psql(`SELECT "StepId" FROM "BookingSlot" WHERE "Id" = ${slot}`);
if (slot) {
  psql(`INSERT INTO "BookingReservation" ("SlotId","StepId","ParticipantGuid","CancelToken") VALUES (${slot}, ${stepBook}, '${g1}', 'qa-cancel-${Date.now()}')`);
  psql(`UPDATE "BookingSlot" SET "BookedCount" = "BookedCount" + 1 WHERE "Id" = ${slot}`);
}
const adv1 = await post('http://localhost:4312/api/protocol-engine/advance', { participantGuid: g1 }, { 'X-Engine-Secret': engineSecret });
ok(adv1.status === 200, 'advance after booking', JSON.stringify(adv1.json));
await sleep(1500);
ok((await mails()).length === 2, 'no new mails after the booking (steps only become available)', (await mails()).length + '');
ok(/DEMOGRAPHIC:SENT REI40:SENT BIGFIVE:SENT EXPERIMENT:SENT/.test(rows(g1)), 'questionnaires + experimental sessions available together', rows(g1));
portal = await get(`http://localhost:4316/api/portal/${ptoken}`);
ok(portal.json.items.filter((i) => i.canOpen).length === 3, 'three questionnaires clickable', portal.json.items.map((i) => `${i.title}[${i.state}${i.canOpen ? '*' : ''}]`).join(', '));
ok(portal.json.items.find((i) => i.kind === 'sessions').state === 'IN_PROGRESS', 'sessions item in progress, no button', '');
const q1 = portal.json.items.find((i) => i.canOpen && /Upitnik 1/.test(i.title));
const oq = q1 && await post(`http://localhost:4316/api/portal/${ptoken}/steps/${q1.stepId}/open`, {});
ok(oq?.status === 200 && /localhost:4300\/link\//.test(oq.json.url), 'questionnaire opens its own app link', oq?.json?.url);
const back = await get(`http://localhost:4310/api/link/${oq?.json?.url?.split('/link/')[1]}/portal`);
ok(back.json.url && back.json.url.includes('/p/' + ptoken), 'the questionnaire app knows the way back to the progress page', JSON.stringify(back.json));

// ---- 2. Intro in the lab -------------------------------------------------------------------------------------------------------------
const sessRows = psql(`SELECT "SessionId"||':'||COALESCE("SequenceOrder"::text,'-') FROM "ParticipantSession" WHERE "ParticipantGuid" = '${g1}' ORDER BY COALESCE("SequenceOrder",0)`).split('\n').join(' ');
ok(sessRows === '1:0 4:1 2:2', 'sessions created: Intro (0), session 1 (Hybrid), session 2 (AI)', sessRows);
// everything the researcher needs before opening: the three questionnaires are required
for (const t of ['DEMOGRAPHIC', 'REI40', 'BIGFIVE']) {
  const id = psql(`SELECT "Id" FROM "ResearchProtocolStep" WHERE "ResearchId" = ${RID} AND "StepType" = '${t}'`);
  await admin('POST', `/protocol-progress/${RID}/participants/qa01/steps/${id}/complete`, {});
}
const open = await admin('POST', `/protocol-progress/${RID}/participants/qa01/review-sessions/4/open`, {});
ok(open.status === 200 && open.json.ok !== false, 'researcher opens session 1', JSON.stringify(open.json).slice(0, 160));
ok(psql(`SELECT COUNT(*) FROM "ParticipantSession" WHERE "ParticipantGuid" = '${g1}' AND "OpenedAt" IS NOT NULL AND "SequenceOrder" IN (0,1)`) === '2', 'Intro was opened together with session 1');
const tokenCR = psql(`SELECT "Token" FROM "SurveyAccessToken" WHERE "ParticipantGuid" = '${g1}' AND "SurveyType" = 'CODE_REVIEW'`);
const login = await post('http://localhost:5000/api/study/link-login', { token: tokenCR });
ok(login.json.sessionName === 'Intro' && login.json.labSession === true && !login.json.baselinePending && !login.json.reviewPending, 'participant lands on the Intro tutorial (no setup, no release)', JSON.stringify(login.json).slice(0, 220));


console.log(fails ? `
${fails} FAILED` : `
all passed`);
