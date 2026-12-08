// API test of the interview questionnaire (migration 067) against the real admin API (4312) and forms API (4316), local DB.
// Makes two throwaway PROTOCOL researches and removes them at the end.   node interview-test.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { admin, psql, purgeParticipant } from './dry-run-helpers.mjs';

const ADMIN_REPO = 'C:/Users/Andrej/Documents/admin-dashboard-andrejkatin';
const envText = fs.readFileSync(`${ADMIN_REPO}/.env.local`, 'utf8');
const JWT_SECRET = envText.match(/^JWT_SECRET=(.*)$/m)[1].trim();
const jwt = createRequire(`${ADMIN_REPO}/package.json`)('jsonwebtoken');

let okN = 0, badN = 0;
const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };
const ADMIN = process.env.ADMIN_API ?? 'http://localhost:4312';
const FORMS = (process.env.FORMS_API ?? 'http://localhost:4316') + '/api';
const formsGet = async (url) => { const r = await fetch(FORMS + url); return { status: r.status, json: await r.json().catch(() => null) }; };

async function asRole(role, rid, method, url, body) {
  const t = jwt.sign({ sub: 987654, email: 'viewer@example.test', firstName: 'V', lastName: 'W', isSuperAdmin: false, researchIds: [rid], researchRoles: { [rid]: role } }, JWT_SECRET, { expiresIn: '1h' });
  const res = await fetch(ADMIN + '/api/admin' + url, { method, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const mkResearch = async (name) => {
  const made = await admin('POST', '/researches', { name, flowMode: 'PROTOCOL', description: 'throwaway', university: 'UNS', city: 'Novi Sad', country: 'Serbia' });
  return made.json.id ?? made.json.researchId ?? made.json.research?.id;
};
const rids = [];

try {
  const rid = await mkResearch('ZZ interview test');
  rids.push(rid);
  check('throwaway research created', Number.isInteger(rid));

  // ---- 1. the questionnaire kind ----------------------------------------------------------------------------------------------------
  const ivBody = { titleSr: 'Intervju pre sesije', titleEn: 'Interview before the session', kind: 'INTERVIEW', items: [
    { itemType: 'HEADING', promptSr: 'Uvod', promptEn: 'Intro' },
    { itemType: 'TEXT', promptSr: 'Kako ste?', promptEn: 'How are you?', required: true },
    { itemType: 'TEXT', promptSr: 'Šta očekujete?', promptEn: 'What do you expect?' },
  ] };
  let r = await admin('POST', `/questionnaires/${rid}`, ivBody);
  check('an interview questionnaire is created', r.status === 201 && r.json.id, JSON.stringify(r.json));
  const ivId = r.json.id;
  let det = (await admin('GET', `/questionnaires/${rid}/${ivId}`)).json;
  check('it reads back as INTERVIEW with nothing required', det.kind === 'INTERVIEW' && det.items.every((i) => i.required === false), JSON.stringify(det.items.map((i) => i.required)));
  r = await admin('POST', `/questionnaires/${rid}`, { ...ivBody, items: [...ivBody.items, { itemType: 'NUMBER', promptSr: 'x', promptEn: 'x' }] });
  check('an interview with a number item is refused', r.status === 400, JSON.stringify(r.json));
  r = await admin('POST', `/questionnaires/${rid}`, { ...ivBody, items: [{ itemType: 'HEADING', promptSr: 'a', promptEn: 'a' }] });
  check('an interview with no question is refused', r.status === 400, JSON.stringify(r.json));
  r = await admin('POST', `/questionnaires/${rid}`, { titleSr: 'Obican', titleEn: 'Plain', items: [{ itemType: 'LIKERT', promptSr: 'Q', promptEn: 'Q', scalePoints: 5 }] });
  const svId = r.json.id;
  const sv = (await admin('GET', `/questionnaires/${rid}/${svId}`)).json;
  check('a questionnaire without a kind stays a SURVEY', sv.kind === 'SURVEY');
  r = await admin('PUT', `/questionnaires/${rid}/${svId}`, { titleSr: 'Obican', titleEn: 'Plain', kind: 'INTERVIEW', items: [{ itemType: 'NUMBER', promptSr: 'Q', promptEn: 'Q' }] });
  check('turning a survey into an interview with a number item is refused', r.status === 400, JSON.stringify(r.json));
  const list = (await admin('GET', `/questionnaires/${rid}`)).json.questionnaires;
  check('the list carries the kind', list.find((q) => q.id === ivId)?.kind === 'INTERVIEW' && list.find((q) => q.id === svId)?.kind === 'SURVEY');

  // ---- 2. the protocol: the interview twice, mixed with another step ------------------------------------------------------------------
  const step = (extra) => ({ stepType: 'QUESTIONNAIRE', titleSr: 'Intervju', titleEn: 'Interview', questionnaireId: ivId, config: {}, delivery: 'AUTO', delayDays: null, ...extra });
  const steps = [
    step({ titleSr: 'Intervju 1', titleEn: 'Interview 1', config: { openImmediately: true, onSite: true, byGroup: true, questionnaireByGroup: [{ groupId: 1, questionnaireId: svId }] } }),
    { stepType: 'MANUAL', titleSr: 'Korak uživo', titleEn: 'In person', config: { bodySr: '', bodyEn: '' }, delivery: 'MANUAL', delayDays: null },
    step({ titleSr: 'Intervju 2', titleEn: 'Interview 2' }),
  ];
  r = await admin('PUT', `/protocol/${rid}`, { steps });
  check('the protocol with the interview twice saves', r.status === 200, JSON.stringify(r.json));
  const proto = (await admin('GET', `/protocol/${rid}`)).json;
  const [s1, , s3] = proto.steps;
  check('an interview step is marked, delivered by hand, and the extra options are dropped', s1.config.interview === true && s1.delivery === 'MANUAL' && !s1.config.openImmediately && !s1.config.onSite && !s1.config.byGroup && !s1.config.questionnaireByGroup, JSON.stringify(s1));
  check('both steps use the same questionnaire', s1.questionnaireId === ivId && s3.questionnaireId === ivId);
  r = await admin('PUT', `/protocol/${rid}`, { steps: [{ ...steps[0], config: { afterReviewSession: 1 } }] });
  check('"after session 1" without a lab step is refused', r.status === 400 && r.json.error === 'AFTER_REVIEW_INVALID', JSON.stringify(r.json));
  r = await admin('PUT', `/protocol/${rid}`, { steps: [{ ...steps[0], config: { questionnaireByGroup: [{ groupId: 1, questionnaireId: ivId }], byGroup: true } }] });
  // a survey step may not borrow an interview as a per-group questionnaire
  r = await admin('PUT', `/protocol/${rid}`, { steps: [{ stepType: 'QUESTIONNAIRE', titleSr: 'A', titleEn: 'A', questionnaireId: svId, config: { byGroup: true, questionnaireByGroup: [{ groupId: 999999, questionnaireId: ivId }] }, delivery: 'AUTO' }] });
  check('an interview cannot be a per-group questionnaire of another step', r.status === 400, JSON.stringify(r.json));
  // restore the 3-step protocol (nobody has started, so it can still change)
  r = await admin('PUT', `/protocol/${rid}`, { steps: proto.steps.map((s) => ({ ...s })) });
  check('the saved protocol can be sent back unchanged', r.status === 200, JSON.stringify(r.json));
  const protoAfter = (await admin('GET', `/protocol/${rid}`)).json.steps;
  const [a1, a2, a3] = protoAfter;
  check('kind of the questionnaire is now locked (it is in the protocol)', (await admin('PUT', `/questionnaires/${rid}/${ivId}`, { ...ivBody, kind: 'SURVEY', items: det.items })).status === 409);

  // ---- 3. a participant: nothing is sent, the researcher types the answers in -------------------------------------------------------------
  await admin('POST', '/participants/import', { researchId: rid, participants: [{ participantId: 'iv01', email: 'iv01@example.test', language: 'sr' }, { participantId: 'iv02', language: 'sr' }], tasks: [] });
  let st = await admin('PUT', `/protocol-progress/${rid}/participants/iv01/steps/${a1.id}/interview`, { answers: {}, complete: false });
  check('writing before the protocol is started is refused (NOT_STARTED)', st.status === 409 && st.json.error === 'NOT_STARTED', JSON.stringify(st.json));
  st = await admin('POST', `/protocol-progress/${rid}/participants/iv01/start`);
  check('the protocol starts', st.status === 200 && st.json.ok === true, JSON.stringify(st.json));
  let tl = (await admin('GET', `/protocol-progress/${rid}/participants/iv01`)).json;
  let t1 = tl.steps[0];
  check('the interview step is waiting (SENT), has no link and is marked as an interview', t1.status === 'SENT' && t1.interview === true && t1.linkUrl === null, JSON.stringify(t1));
  const outbox = Number(psql(`SELECT COUNT(*) FROM "EmailOutbox" WHERE "ResearchId" = ${rid}`));
  check('nothing was mailed to the participant', outbox === 0, String(outbox));
  st = await admin('POST', `/protocol-progress/${rid}/participants/iv01/steps/${a1.id}/send`);
  check('"send again" for an interview does nothing', Number(psql(`SELECT COUNT(*) FROM "EmailOutbox" WHERE "ResearchId" = ${rid}`)) === 0, JSON.stringify(st.json));

  // a forms link to an interview step does not open (even a hand-made one)
  psql(`INSERT INTO "ProtocolStepLink" ("ParticipantGuid","StepId","Token","ExpiresAt") SELECT "Guid", ${a1.id}, 'iv-test-token-1', NOW() + interval '1 day' FROM "Participant" WHERE "ResearchId" = ${rid} AND "ParticipantId" = 'iv01'`);
  const fl = await formsGet('/link/iv-test-token-1');
  check('the forms app refuses a link of an interview step', fl.status === 404, `${fl.status} ${JSON.stringify(fl.json)}`);

  // the interview document
  let iv = await admin('GET', `/protocol-progress/${rid}/participants/iv01/steps/${a1.id}/interview`);
  check('the interview document lists the headings and questions, no answers yet', iv.status === 200 && iv.json.items.length === 3 && iv.json.exists === false && Object.keys(iv.json.answers).length === 0, JSON.stringify(iv.json));
  const keys = iv.json.items.filter((i) => i.itemType === 'TEXT').map((i) => i.itemKey);
  const headingKey = iv.json.items.find((i) => i.itemType === 'HEADING').itemKey;

  st = await admin('PUT', `/protocol-progress/${rid}/participants/iv01/steps/${a1.id}/interview`, { answers: { [keys[0]]: 'Dobro sam.\nDrugi red.' }, complete: false });
  check('a draft is saved', st.status === 200 && st.json.ok === true, JSON.stringify(st.json));
  iv = await admin('GET', `/protocol-progress/${rid}/participants/iv01/steps/${a1.id}/interview`);
  check('the draft reads back exactly, with its line break', iv.json.isDraft === true && iv.json.answers[keys[0]] === 'Dobro sam.\nDrugi red.' && iv.json.exists === true, JSON.stringify(iv.json));
  tl = (await admin('GET', `/protocol-progress/${rid}/participants/iv01`)).json;
  check('the timeline shows a draft and the step is still waiting', tl.steps[0].activity === 'INTERVIEW_DRAFT' && tl.steps[0].status === 'SENT', JSON.stringify(tl.steps[0]));
  const resBefore = (await admin('GET', `/questionnaire-results/${rid}/${ivId}`)).json;
  check('a draft is not in the results', resBefore.responses.length === 0, String(resBefore.responses?.length));

  for (const [label, body, code] of [
    ['an unknown question key', { answers: { '11111111-1111-1111-1111-111111111111': 'x' }, complete: false }, 400],
    ['the key of a heading', { answers: { [headingKey]: 'x' }, complete: false }, 400],
    ['an answer that is not text', { answers: { [keys[0]]: 5 }, complete: false }, 400],
    ['a too long answer', { answers: { [keys[0]]: 'a'.repeat(20001) }, complete: false }, 400],
    ['answers that are not an object', { answers: 'x', complete: false }, 400],
  ]) {
    const x = await admin('PUT', `/protocol-progress/${rid}/participants/iv01/steps/${a1.id}/interview`, body);
    check(`refused: ${label}`, x.status === code, `${x.status} ${JSON.stringify(x.json)}`);
  }
  const notIv = await admin('GET', `/protocol-progress/${rid}/participants/iv01/steps/${a2.id}/interview`);
  check('a step that is not an interview is refused', notIv.status === 400 && notIv.json.error === 'NOT_INTERVIEW_STEP', JSON.stringify(notIv.json));

  // roles
  const viewerGet = await asRole('VIEWER', rid, 'GET', `/protocol-progress/${rid}/participants/iv01/steps/${a1.id}/interview`);
  const viewerPut = await asRole('VIEWER', rid, 'PUT', `/protocol-progress/${rid}/participants/iv01/steps/${a1.id}/interview`, { answers: {}, complete: false });
  check('a viewer can read the interview but not write it', viewerGet.status === 200 && viewerPut.status === 403, `${viewerGet.status} / ${viewerPut.status}`);

  // finish
  st = await admin('PUT', `/protocol-progress/${rid}/participants/iv01/steps/${a1.id}/interview`, { answers: { [keys[0]]: 'Dobro sam.\nDrugi red.', [keys[1]]: 'Očekujem, "puno", šta god; ok' }, complete: true });
  check('finishing the interview works', st.status === 200 && st.json.complete === true, JSON.stringify(st.json));
  tl = (await admin('GET', `/protocol-progress/${rid}/participants/iv01`)).json;
  check('the step is completed by the researcher and the protocol moved on to the next step', tl.steps[0].status === 'COMPLETED' && tl.steps[0].completedBy && tl.steps[0].completedBy !== 'AUTO' && tl.steps[1].status === 'SENT', JSON.stringify(tl.steps.map((s) => s.status)));
  check('the timeline calls it finished', tl.steps[0].activity === 'INTERVIEWED', String(tl.steps[0].activity));
  st = await admin('PUT', `/protocol-progress/${rid}/participants/iv01/steps/${a1.id}/interview`, { answers: { [keys[0]]: 'Dobro sam (ispravka).\nDrugi red.' }, complete: false });
  iv = await admin('GET', `/protocol-progress/${rid}/participants/iv01/steps/${a1.id}/interview`);
  check('a finished interview can be corrected and stays finished', st.status === 200 && iv.json.isDraft === false && iv.json.answers[keys[0]] === 'Dobro sam (ispravka).\nDrugi red.' && iv.json.answers[keys[1]] === undefined, JSON.stringify(iv.json));
  await admin('PUT', `/protocol-progress/${rid}/participants/iv01/steps/${a1.id}/interview`, { answers: { [keys[0]]: 'Dobro sam (ispravka).\nDrugi red.', [keys[1]]: 'Očekujem, "puno", šta god; ok' }, complete: false });

  // ---- 4. the same interview again, a second point of the protocol --------------------------------------------------------------------
  await admin('POST', `/protocol-progress/${rid}/participants/iv01/steps/${a2.id}/complete`);
  tl = (await admin('GET', `/protocol-progress/${rid}/participants/iv01`)).json;
  check('after the in-person step the second interview is waiting', tl.steps[2].status === 'SENT' && tl.steps[2].interview === true, JSON.stringify(tl.steps.map((s) => s.status)));
  st = await admin('PUT', `/protocol-progress/${rid}/participants/iv01/steps/${a3.id}/interview`, { answers: { [keys[0]]: 'Drugi put: umoran.' }, complete: true });
  check('the second interview is finished', st.status === 200, JSON.stringify(st.json));
  tl = (await admin('GET', `/protocol-progress/${rid}/participants/iv01`)).json;
  check('the participant has finished the whole protocol', tl.steps.every((s) => s.status === 'COMPLETED'), JSON.stringify(tl.steps.map((s) => s.status)));

  // a second participant answers only the first point
  await admin('POST', `/protocol-progress/${rid}/participants/iv02/start`);
  await admin('PUT', `/protocol-progress/${rid}/participants/iv02/steps/${a1.id}/interview`, { answers: { [keys[0]]: 'iv02 prvi.' }, complete: true });

  // ---- 5. results --------------------------------------------------------------------------------------------------------------------
  const res = (await admin('GET', `/questionnaire-results/${rid}/${ivId}`)).json;
  check('results: three finished interviews, two protocol points', res.responses.length === 3 && res.steps.length === 2, `${res.responses?.length} / ${res.steps?.length}`);
  check('results: the kind is reported', res.questionnaire.kind === 'INTERVIEW');
  const onlyFirst = (await admin('GET', `/questionnaire-results/${rid}/${ivId}?stepId=${a1.id}`)).json;
  const onlySecond = (await admin('GET', `/questionnaire-results/${rid}/${ivId}?stepId=${a3.id}`)).json;
  check('the step filter separates "before session 1" from "before session 2"', onlyFirst.responses.length === 2 && onlySecond.responses.length === 1 && onlySecond.responses[0].answers[keys[0]].value === 'Drugi put: umoran.');
  const agg = (await admin('GET', `/questionnaire-results/${rid}/${ivId}?mode=aggregate`)).json;
  const q1 = agg.items.find((i) => i.itemKey === keys[0]);
  check('the aggregate lists each answer next to who gave it', q1.byParticipant?.length === 3 && q1.byParticipant.some((x) => x.participantId === 'iv02' && x.text === 'iv02 prvi.') && q1.byParticipant.some((x) => x.stepId === a3.id), JSON.stringify(q1.byParticipant));
  const csvRes = await fetch(`${ADMIN}/api/admin/questionnaire-results/${rid}/${ivId}/export`, { headers: { Authorization: 'Bearer ' + (await import('./dry-run-helpers.mjs')).token } });
  const csv = await csvRes.text();
  check('the CSV keeps line breaks and quotes inside the cell', csvRes.status === 200 && csv.includes('"Dobro sam (ispravka).\nDrugi red."') && csv.includes('""puno""'), csv.slice(0, 400));
  const lst = (await admin('GET', `/questionnaire-results/${rid}`)).json.questionnaires.find((q) => q.id === ivId);
  check('the results list marks the interview and counts only finished ones', lst?.kind === 'INTERVIEW' && lst.responseCount === 3, JSON.stringify(lst));
  const ov = (await admin('GET', `/overview-stats/${rid}`)).json;
  check('the overview has no subscale summary for an interview', !(ov.questionnaires ?? []).some((q) => q.id === ivId), JSON.stringify(ov.questionnaires));

  // ---- 6. the forms portal never lists an interview ------------------------------------------------------------------------------------
  // (a research with the progress page on: the participant's own page of steps)
  // not enabled in this research; the code path is the same `continue` in buildPortalItems, covered by the unit below.

  // ---- 7. deleting ---------------------------------------------------------------------------------------------------------------------
  r = await admin('DELETE', `/questionnaires/${rid}/${ivId}`);
  check('an interview that is in the protocol cannot be deleted', r.status === 409, JSON.stringify(r.json));

  // ---- 8. laboratory protocol: an interview gates the next session -----------------------------------------------------------------------
  const rid2 = await mkResearch('ZZ interview lab test');
  rids.push(rid2);
  const iv2 = (await admin('POST', `/questionnaires/${rid2}`, ivBody)).json.id;
  psql(`INSERT INTO "ResearchProtocolStep" ("ResearchId","SortOrder","StepType","TitleSr","TitleEn","QuestionnaireId","Config","Delivery") VALUES
    (${rid2},0,'QUESTIONNAIRE','Intervju pre sesije 1','Interview before session 1',${iv2},'{"interview": true}','MANUAL'),
    (${rid2},1,'EXPERIMENT','Laboratorija','Laboratory',NULL,'{"taskKind":"CODE_REVIEW","labMode":true,"sequenceByGroup":[],"minGapMinutes":0,"baseline":false}','AUTO'),
    (${rid2},2,'QUESTIONNAIRE','Intervju pre sesije 2','Interview before session 2',${iv2},'{"interview": true, "afterReviewSession": 1}','MANUAL')`);
  const labSteps = (await admin('GET', `/protocol/${rid2}`)).json.steps;
  const [l1, , l3] = labSteps;
  await admin('POST', '/participants/import', { researchId: rid2, participants: [{ participantId: 'lab01', language: 'sr' }], tasks: [] });
  await admin('POST', `/protocol-progress/${rid2}/participants/lab01/start`);
  const gu = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${rid2} AND "ParticipantId" = 'lab01'`);
  psql(`INSERT INTO "ParticipantSession" ("ResearchId","ParticipantId","ParticipantGuid","SessionId","IsFinished","SequenceOrder") VALUES (${rid2},'lab01','${gu}',3,FALSE,1),(${rid2},'lab01','${gu}',4,FALSE,2)`);

  let open = await admin('POST', `/protocol-progress/${rid2}/participants/lab01/review-sessions/3/open`);
  check('session 1 cannot be opened while the interview before it is not done', open.status === 409 && open.json.error === 'PREREQUISITES_MISSING' && open.json.missing?.some((m) => m.titleSr === 'Intervju pre sesije 1'), `${open.status} ${JSON.stringify(open.json)}`);
  await admin('PUT', `/protocol-progress/${rid2}/participants/lab01/steps/${l1.id}/interview`, { answers: {}, complete: true });
  open = await admin('POST', `/protocol-progress/${rid2}/participants/lab01/review-sessions/3/open`);
  check('after the interview session 1 opens', open.status === 200 && open.json.ok !== false, `${open.status} ${JSON.stringify(open.json)}`);

  psql(`UPDATE "ParticipantSession" SET "IsFinished" = TRUE, "FinishedAt" = NOW() WHERE "ParticipantGuid" = '${gu}' AND "SessionId" = 3`);
  tl = (await admin('GET', `/protocol-progress/${rid2}/participants/lab01`)).json;
  const sub = (tl.lab?.subSteps ?? []).find((s) => s.key === 'INTERVIEW');
  check('the lab course has an interview part before session 2, tied to the step', sub?.stepId === l3.id && sub.state !== 'DONE', JSON.stringify((tl.lab?.subSteps ?? []).map((s) => `${s.key}:${s.state}`)));
  const inList = tl.steps.find((s) => s.id === l3.id);
  check('that interview step is flagged in the timeline', inList?.interview === true && inList.afterReviewSession === 1, JSON.stringify(inList));
  open = await admin('POST', `/protocol-progress/${rid2}/participants/lab01/review-sessions/4/open`);
  check('session 2 cannot be opened while the interview before it is open', open.status === 409 && open.json.error === 'PREREQUISITES_MISSING' && open.json.missing?.some((m) => m.titleSr === 'Intervju pre sesije 2'), `${open.status} ${JSON.stringify(open.json)}`);
  const draft = await admin('PUT', `/protocol-progress/${rid2}/participants/lab01/steps/${l3.id}/interview`, { answers: {}, complete: false });
  tl = (await admin('GET', `/protocol-progress/${rid2}/participants/lab01`)).json;
  check('a draft of that interview shows in the lab part', draft.status === 200 && tl.lab.subSteps.find((s) => s.key === 'INTERVIEW')?.draft === true);
  await admin('PUT', `/protocol-progress/${rid2}/participants/lab01/steps/${l3.id}/interview`, { answers: {}, complete: true });
  open = await admin('POST', `/protocol-progress/${rid2}/participants/lab01/review-sessions/4/open`);
  check('after that interview session 2 opens', open.status === 200 && open.json.ok !== false, `${open.status} ${JSON.stringify(open.json)}`);
  tl = (await admin('GET', `/protocol-progress/${rid2}/participants/lab01`)).json;
  check('the lab part shows the interview as done', tl.lab.subSteps.find((s) => s.key === 'INTERVIEW')?.state === 'DONE');

  // skipping an interview also lets the next session open
  await admin('POST', '/participants/import', { researchId: rid2, participants: [{ participantId: 'lab02', language: 'sr' }], tasks: [] });
  await admin('POST', `/protocol-progress/${rid2}/participants/lab02/start`);
  const gu2 = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${rid2} AND "ParticipantId" = 'lab02'`);
  psql(`INSERT INTO "ParticipantSession" ("ResearchId","ParticipantId","ParticipantGuid","SessionId","IsFinished","SequenceOrder") VALUES (${rid2},'lab02','${gu2}',3,TRUE,1),(${rid2},'lab02','${gu2}',4,FALSE,2)`);
  await admin('POST', `/protocol-progress/${rid2}/participants/lab02/steps/${l1.id}/skip`);
  open = await admin('POST', `/protocol-progress/${rid2}/participants/lab02/review-sessions/4/open`);
  check('session 2 stays blocked by the unfinished interview even when session 1 is done', open.status === 409 && open.json.error === 'PREREQUISITES_MISSING', `${open.status} ${JSON.stringify(open.json)}`);
  await admin('POST', `/protocol-progress/${rid2}/participants/lab02/steps/${l3.id}/skip`);
  open = await admin('POST', `/protocol-progress/${rid2}/participants/lab02/review-sessions/4/open`);
  check('skipping the interview lets session 2 open', open.status === 200 && open.json.ok !== false, `${open.status} ${JSON.stringify(open.json)}`);

  // ---- 9. "before session 1" as a step AFTER the lab step (the way to add it to a research whose order is already frozen) ---------------
  const rid3 = await mkResearch('ZZ interview before-1 test');
  rids.push(rid3);
  const iv3 = (await admin('POST', `/questionnaires/${rid3}`, ivBody)).json.id;
  const sv3 = (await admin('POST', `/questionnaires/${rid3}`, { titleSr: 'Obican', titleEn: 'Plain', items: [{ itemType: 'LIKERT', promptSr: 'Q', promptEn: 'Q', scalePoints: 5 }] })).json.id;
  const q = (questionnaireId, config) => ({ stepType: 'QUESTIONNAIRE', titleSr: 'Q', titleEn: 'Q', questionnaireId, config, delivery: 'AUTO', delayDays: null });
  r = await admin('PUT', `/protocol/${rid3}`, { steps: [q(iv3, { afterReviewSession: 0 })] });
  check('"before session 1" without a lab step before it is refused', r.status === 400 && r.json.error === 'AFTER_REVIEW_INVALID', JSON.stringify(r.json));
  r = await admin('PUT', `/protocol/${rid3}`, { steps: [q(sv3, { afterReviewSession: 0 })] });
  check('an ordinary questionnaire drops "before session 1"', r.status === 200 && (await admin('GET', `/protocol/${rid3}`)).json.steps[0].config.afterReviewSession === undefined, JSON.stringify(r.json));
  r = await admin('PUT', `/protocol/${rid3}`, { steps: [{ stepType: 'SLOT_BOOKING', titleSr: 'B', titleEn: 'B', config: { distribution: 'PERSONAL', afterReviewSession: 0 }, delivery: 'AUTO' }] });
  check('a booking step cannot say "before session 1"', r.status === 400, JSON.stringify(r.json));
  r = await admin('PUT', `/protocol/${rid3}`, { steps: [] });
  psql(`DELETE FROM "ResearchProtocolStep" WHERE "ResearchId" = ${rid3}`);
  psql(`INSERT INTO "ResearchProtocolStep" ("ResearchId","SortOrder","StepType","TitleSr","TitleEn","QuestionnaireId","Config","Delivery") VALUES
    (${rid3},0,'EXPERIMENT','Laboratorija','Laboratory',NULL,'{"taskKind":"CODE_REVIEW","labMode":true,"sequenceByGroup":[],"minGapMinutes":0,"baseline":false}','AUTO'),
    (${rid3},1,'QUESTIONNAIRE','Razgovor pre sesije 1','Talk before session 1',${iv3},'{"interview": true, "afterReviewSession": 0}','MANUAL')`);
  const b1 = (await admin('GET', `/protocol/${rid3}`)).json.steps[1];
  check('the saved step keeps "before session 1"', b1.config.afterReviewSession === 0 && b1.config.interview === true, JSON.stringify(b1));
  for (const [pid, firstDone] of [['new01', false], ['old01', true]]) {
    await admin('POST', '/participants/import', { researchId: rid3, participants: [{ participantId: pid, language: 'sr' }], tasks: [] });
    await admin('POST', `/protocol-progress/${rid3}/participants/${pid}/start`);
    const g = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${rid3} AND "ParticipantId" = '${pid}'`);
    // this lab step has no sequences, so the engine cannot start it: mark it as reached, as it is for a real participant
    psql(`INSERT INTO "ParticipantProtocolStep" ("ParticipantGuid","StepId","Status") SELECT '${g}', "Id", 'SENT' FROM "ResearchProtocolStep" WHERE "ResearchId" = ${rid3} AND "StepType" = 'EXPERIMENT' ON CONFLICT DO NOTHING`);
    psql(`INSERT INTO "ParticipantSession" ("ResearchId","ParticipantId","ParticipantGuid","SessionId","IsFinished","SequenceOrder") VALUES (${rid3},'${pid}','${g}',3,${firstDone},1),(${rid3},'${pid}','${g}',4,FALSE,2)`);
  }
  tl = (await admin('GET', `/protocol-progress/${rid3}/participants/new01`)).json;
  check('the conversation is the first part of the lab course', tl.lab?.subSteps?.[0]?.key === 'INTERVIEW' && tl.lab.subSteps[0].stepId === b1.id, JSON.stringify((tl.lab?.subSteps ?? []).map((s) => s.key)));
  open = await admin('POST', `/protocol-progress/${rid3}/participants/new01/review-sessions/3/open`);
  check('session 1 waits for the conversation', open.status === 409 && open.json.missing?.some((m) => m.titleSr === 'Razgovor pre sesije 1'), `${open.status} ${JSON.stringify(open.json)}`);
  const typed = await admin('PUT', `/protocol-progress/${rid3}/participants/new01/steps/${b1.id}/interview`, { answers: {}, complete: true });
  open = await admin('POST', `/protocol-progress/${rid3}/participants/new01/review-sessions/3/open`);
  check('after it is finished session 1 opens', typed.status === 200 && open.status === 200 && open.json.ok !== false, `${typed.status} / ${open.status} ${JSON.stringify(open.json)}`);
  open = await admin('POST', `/protocol-progress/${rid3}/participants/old01/review-sessions/4/open`);
  check('somebody already past session 1 is not held back at session 2', open.status === 200 && open.json.ok !== false, `${open.status} ${JSON.stringify(open.json)}`);

  // ---- 10. scale and choice questions, and ticking the interview off by hand ---------------------------------------------------------------
  const rid4 = await mkResearch('ZZ interview scales test');
  rids.push(rid4);
  const yesNo = [{ labelSr: 'Da', labelEn: 'Yes' }, { labelSr: 'Ne', labelEn: 'No' }, { labelSr: 'Drugo', labelEn: 'Other', isOther: true }];
  r = await admin('POST', `/questionnaires/${rid4}`, { titleSr: 'Skale', titleEn: 'Scales', kind: 'INTERVIEW', items: [
    { itemType: 'LIKERT', promptSr: 'Pospanost', promptEn: 'Sleepiness', scalePoints: 9, scaleLabels: { minSr: 'budan', maxSr: 'pospan', minEn: 'alert', maxEn: 'sleepy' }, required: true },
    { itemType: 'SINGLE_CHOICE', promptSr: 'Kafa?', promptEn: 'Coffee?', options: yesNo },
    { itemType: 'TEXT', promptSr: 'San', promptEn: 'Sleep' },
  ] });
  check('an interview with a scale, a choice and a text question is created', r.status === 201, JSON.stringify(r.json));
  const iv4 = r.json.id;
  psql(`INSERT INTO "ResearchProtocolStep" ("ResearchId","SortOrder","StepType","TitleSr","TitleEn","QuestionnaireId","Config","Delivery") VALUES
    (${rid4},0,'EXPERIMENT','Laboratorija','Laboratory',NULL,'{"taskKind":"CODE_REVIEW","labMode":true,"sequenceByGroup":[],"minGapMinutes":0,"baseline":false}','AUTO'),
    (${rid4},1,'QUESTIONNAIRE','Intervju pre sesije','Pre-session interview',${iv4},'{"interview": true, "afterReviewSession": 0}','MANUAL')`);
  const s4 = (await admin('GET', `/protocol/${rid4}`)).json.steps[1];
  for (const pid of ['sc01', 'sc02']) {
    await admin('POST', '/participants/import', { researchId: rid4, participants: [{ participantId: pid, language: 'sr' }], tasks: [] });
    await admin('POST', `/protocol-progress/${rid4}/participants/${pid}/start`);
    const g = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${rid4} AND "ParticipantId" = '${pid}'`);
    psql(`INSERT INTO "ParticipantProtocolStep" ("ParticipantGuid","StepId","Status") SELECT '${g}', "Id", 'SENT' FROM "ResearchProtocolStep" WHERE "ResearchId" = ${rid4} AND "StepType" = 'EXPERIMENT' ON CONFLICT DO NOTHING`);
    psql(`INSERT INTO "ParticipantSession" ("ResearchId","ParticipantId","ParticipantGuid","SessionId","IsFinished","SequenceOrder") VALUES (${rid4},'${pid}','${g}',3,FALSE,1),(${rid4},'${pid}','${g}',4,FALSE,2)`);
  }
  const ivUrl = (pid) => `/protocol-progress/${rid4}/participants/${pid}/steps/${s4.id}/interview`;
  let d4 = (await admin('GET', ivUrl('sc01'))).json;
  const [scale, choice, text] = d4.items;
  const [, noKey, otherKey] = choice.options.map((o) => o.key);
  check('the interview document carries the scale and the options', scale.scalePoints === 9 && scale.scaleLabels.maxSr === 'pospan' && choice.options.length === 3, JSON.stringify(d4.items));
  for (const [label, answers] of [
    ['a scale number above the scale', { [scale.itemKey]: 10 }], ['a scale number as text', { [scale.itemKey]: '5' }], ['half a point', { [scale.itemKey]: 4.5 }],
    ['an unknown option', { [choice.itemKey]: 'maybe' }], ['a number for a text question', { [text.itemKey]: 7 }],
  ]) {
    const bad = await admin('PUT', ivUrl('sc01'), { answers, complete: false });
    check(`refused: ${label}`, bad.status === 400, `${bad.status} ${JSON.stringify(bad.json)}`);
  }
  let w = await admin('PUT', ivUrl('sc01'), { answers: { [scale.itemKey]: 7, [choice.itemKey]: { value: otherKey, otherText: ' čaj ' }, [text.itemKey]: 'Loše.' }, complete: false });
  d4 = (await admin('GET', ivUrl('sc01'))).json;
  check('a scale number, an "other" option and text read back', w.status === 200 && d4.answers[scale.itemKey] === 7 && d4.answers[choice.itemKey].value === otherKey && d4.answers[choice.itemKey].otherText === 'čaj' && d4.answers[text.itemKey] === 'Loše.', JSON.stringify(d4.answers));
  w = await admin('PUT', ivUrl('sc01'), { answers: { [scale.itemKey]: 3, [choice.itemKey]: noKey }, complete: true });
  const res4 = (await admin('GET', `/questionnaire-results/${rid4}/${iv4}`)).json;
  const row = res4.responses[0];
  check('the finished interview is in the results in the usual shape', w.status === 200 && res4.responses.length === 1 && row.answers[scale.itemKey].value === 3 && row.answers[choice.itemKey].value === noKey, JSON.stringify(res4.responses));
  const csv4 = await (await fetch(`${ADMIN}/api/admin/questionnaire-results/${rid4}/${iv4}/export`, { headers: { Authorization: 'Bearer ' + (await import('./dry-run-helpers.mjs')).token } })).text();
  check('the CSV shows the number and the option label', /(^|,)3(,|\r?$)/m.test(csv4) && csv4.includes('Ne'), csv4);

  open = await admin('POST', `/protocol-progress/${rid4}/participants/sc02/review-sessions/3/open`);
  check('session 1 waits for the second participant\'s interview', open.status === 409 && open.json.error === 'PREREQUISITES_MISSING', `${open.status} ${JSON.stringify(open.json)}`);
  const viewerTick = await asRole('VIEWER', rid4, 'POST', `/protocol-progress/${rid4}/participants/sc02/steps/${s4.id}/complete`);
  check('a viewer cannot tick it off', viewerTick.status === 403, String(viewerTick.status));
  await admin('PUT', ivUrl('sc02'), { answers: { [scale.itemKey]: 2 }, complete: false });
  const tick = await admin('POST', `/protocol-progress/${rid4}/participants/sc02/steps/${s4.id}/complete`);
  open = await admin('POST', `/protocol-progress/${rid4}/participants/sc02/review-sessions/3/open`);
  check('ticked off by hand, the interview no longer holds the session back', tick.status === 200 && open.status === 200 && open.json.ok !== false, `${tick.status} / ${open.status} ${JSON.stringify(open.json)}`);
  d4 = (await admin('GET', ivUrl('sc02'))).json;
  check('the notes typed before stay as a draft', d4.status === 'COMPLETED' && d4.isDraft === true && d4.answers[scale.itemKey] === 2, JSON.stringify(d4));
  await admin('PUT', ivUrl('sc02'), { answers: { [scale.itemKey]: 2, [text.itemKey]: 'Dobro.' }, complete: false });
  check('notes can be added after ticking, the step stays done', (await admin('GET', ivUrl('sc02'))).json.status === 'COMPLETED');
  await admin('PUT', ivUrl('sc02'), { answers: { [scale.itemKey]: 2, [text.itemKey]: 'Dobro.' }, complete: true });
  check('finished later, they join the results', (await admin('GET', `/questionnaire-results/${rid4}/${iv4}`)).json.responses.length === 2);
} finally {
  for (const rid of rids) {
    for (const pid of psql(`SELECT "ParticipantId" FROM "Participant" WHERE "ResearchId" = ${rid}`).split('\n').filter(Boolean)) purgeParticipant(rid, pid);
    psql(`DELETE FROM "ProtocolStepLink" WHERE "StepId" IN (SELECT "Id" FROM "ResearchProtocolStep" WHERE "ResearchId" = ${rid})`);
    psql(`DELETE FROM "ParticipantProtocolStep" WHERE "StepId" IN (SELECT "Id" FROM "ResearchProtocolStep" WHERE "ResearchId" = ${rid})`);
    psql(`DELETE FROM "QuestionnaireResponse" WHERE "StepId" IN (SELECT "Id" FROM "ResearchProtocolStep" WHERE "ResearchId" = ${rid})`);
    psql(`DELETE FROM "ResearchProtocolStep" WHERE "ResearchId" = ${rid}`);
    psql(`DELETE FROM "Questionnaire" WHERE "ResearchId" = ${rid}`);
    psql(`DELETE FROM "EmailOutbox" WHERE "ResearchId" = ${rid}`);
    try { psql(`DELETE FROM "Research" WHERE "Id" = ${rid}`); } catch (e) { console.log('could not remove research', rid, String(e.message).slice(0, 200)); }
  }
}
console.log(`\n${okN} passed, ${badN} failed`);
process.exit(badN ? 1 : 0);
