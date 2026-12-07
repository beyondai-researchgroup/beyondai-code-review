// Part 2 of the post-demo API check: continues with qa01 (left in the state post-demo-test.mjs ends in: session 1 opened, Intro on screen).
// The Intro is finished the way the real flow does it (decision, NASA-TLX without weightings, no post-session questionnaire), then the admin
// timeline's detailed course is read. Deletes qa01 / qa02 at the end. Usage: node post-demo-test2.mjs [researchId]
import { admin, psql, purgeParticipant } from './dry-run-helpers.mjs';

const RID = Number(process.argv[2] ?? 343);
let fails = 0;
const ok = (cond, label, extra = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra ? ' | ' + extra : '')); if (!cond) fails++; };
const post = async (url, body) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, json: j }; };
const get = async (url) => { const r = await fetch(url); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, json: j }; };
const g1 = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = 'qa01'`);
const tokenCR = psql(`SELECT "Token" FROM "SurveyAccessToken" WHERE "ParticipantGuid" = '${g1}' AND "SurveyType" = 'CODE_REVIEW'`);

psql(`INSERT INTO "ReviewDecision" ("ParticipantId","ParticipantGuid","SessionId","ReviewMode","Decision","Comment") VALUES ('qa01','${g1}',1,'Ai','Accepted','x')`);
const tlx = await post('http://localhost:4000/api/db/result', {
  participantId: 'qa01', sessionId: 'Uvodna sesija', language: 'sr', mentalDemand: 10, physicalDemand: 5, temporalDemand: 8, performance: 12, effort: 9, frustration: 4,
  weightMental: null, weightPhysical: null, weightTemporal: null, weightPerf: null, weightEffort: null, weightFrust: null,
  rawTLX: 8, weightedTLX: null, configScores: true, configWeightings: false, durationTotalSec: 30, durationScalesSec: 30, durationComparisonsSec: null,
});
ok(tlx.status === 201 || tlx.status === 200, 'Intro TLX saved (scales only)', JSON.stringify(tlx.json).slice(0, 120));
const cfg = await get('http://localhost:4000/api/db/tlx-config/qa01');
ok(cfg.json.includeWeightings === false && cfg.json.decisionSatisfaction === true, 'TLX config: no weightings, protocol research', JSON.stringify(cfg.json));
const fin = await post('http://localhost:4000/api/db/session-finished', { participantId: 'qa01', sessionId: 1 });
ok(fin.status === 200 && fin.json.protocol === true, 'session-finished for the Intro (no post-session questionnaire involved)', JSON.stringify(fin.json));
ok(psql(`SELECT "IsFinished" FROM "ParticipantSession" WHERE "ParticipantGuid" = '${g1}' AND "SequenceOrder" = 0`) === 't', 'Intro session finished');
const login2 = await post('http://localhost:5000/api/study/link-login', { token: tokenCR });
ok(login2.json.sessionId === 4 && login2.json.baselinePending === true, 'next screen: instrument setup of session 1', JSON.stringify(login2.json).slice(0, 180));

const tl = await admin('GET', `/protocol-progress/${RID}/participants/qa01`);
const subs = tl.json.lab?.subSteps ?? [];
console.log('  sub-steps:', subs.map((x) => `${x.order ? 'S' + x.order + '.' : ''}${x.key}[${x.state[0]}]`).join(' '));
ok(subs[0]?.key === 'INTRO' && subs[0].state === 'DONE' && subs[1]?.key === 'INTRO_TLX' && subs[1].state === 'DONE', 'admin sub-steps: the Intro and its TLX are done');
const open1 = subs.find((x) => x.key === 'OPEN' && x.order === 1);
const setup1 = subs.find((x) => x.key === 'SETUP' && x.order === 1);
ok(open1?.state === 'DONE' && setup1?.state === 'ACTIVE', 'admin sub-steps: session 1 opened, instrument setup is the active part');
const keys = subs.map((x) => x.key).join(',');
ok(keys === 'INTRO,INTRO_TLX,OPEN,SETUP,RELEASE,REVIEW,TLX,POST,BOOKING,OPEN,SETUP,RELEASE,REVIEW,TLX,POST,FINAL', 'admin sub-steps in the agreed order', keys);
ok(tl.json.steps.filter((x) => x.labMode).length === 1, 'one lab step in the timeline');
ok(tl.json.portal && /\/p\//.test(tl.json.portal.url ?? ''), 'admin timeline carries the progress-page address', tl.json.portal?.url ?? '');

// the lab step is not complete until session 2 is done: the Intro alone does not complete it
const labDone = psql(`SELECT pp."Status" FROM "ParticipantProtocolStep" pp JOIN "ResearchProtocolStep" s ON s."Id" = pp."StepId" WHERE pp."ParticipantGuid" = '${g1}' AND s."StepType" = 'EXPERIMENT'`);
ok(labDone === 'SENT', 'lab step still in progress after the Intro', labDone);

for (const pid of ['qa01', 'qa02']) purgeParticipant(RID, pid);
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
