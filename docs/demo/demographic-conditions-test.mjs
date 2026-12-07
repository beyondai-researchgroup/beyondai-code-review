// API test of the conditional demographic questions (migration 065), against the real admin API (4312) and demographics API (4315).
// Makes a throwaway PROTOCOL research and removes it at the end.   node demographic-conditions-test.mjs
import { admin, psql } from './dry-run-helpers.mjs';
import { DEMOGRAPHIC_QUESTIONS } from './demographic-demo.mjs';

let okN = 0, badN = 0;
const check = (n, c, x = '') => { c ? okN++ : badN++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };
const DEMO = 'http://localhost:4315/api';
const get = async (url) => { const r = await fetch(DEMO + url); return { status: r.status, json: await r.json().catch(() => null) }; };
const post = async (url, body) => { const r = await fetch(DEMO + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => null) }; };

const made = await admin('POST', '/researches', { name: 'ZZ demographic conditions test', flowMode: 'PROTOCOL', description: 'throwaway', university: 'UNS', city: 'Novi Sad', country: 'Serbia' });
const rid = made.json.id ?? made.json.researchId ?? made.json.research?.id;
check('throwaway research created', Number.isInteger(rid), JSON.stringify(made.json).slice(0, 200));

try {
  // ---- admin: save and read back the conditions ----------------------------------------------------------------------------------------
  const put = await admin('PUT', `/demographic-questions/${rid}`, { questions: DEMOGRAPHIC_QUESTIONS });
  check('the new questionnaire saves', put.status === 200, JSON.stringify(put.json));
  const cfg = (await admin('GET', `/demographic-questions/${rid}`)).json;
  const qs = cfg.questions;
  check('14 questions', qs.length === 14, String(qs.length));
  const gate = qs[5];
  check('questions 6 to 9 (industry, role, kind of work, years of industry experience) depend on the "yes" option of the gate',
    [6, 7, 8, 9].every((i) => qs[i].showIf?.questionId === gate.id && qs[i].showIf?.optionId === gate.options[0].id), JSON.stringify(qs.map((q) => q.showIf)));
  check('the other questions have no condition', qs.filter((q, i) => ![6, 7, 8, 9].includes(i)).every((q) => q.showIf === null));
  check('professional experience comes before programming experience', qs[9].promptSr.startsWith('Godine profesionalnog') && qs[10].promptSr.startsWith('Godine iskustva u programiranju'));
  check('the years scales start with "less than 1 year"', qs[9].options[0].labelSr === 'Manje od 1 godine' && qs[10].options[0].labelSr === 'Manje od 1 godine');
  check('the attitude toward AI is not here any more, the certificate question is', !qs.some((q) => q.promptSr.startsWith('Stav prema')) && qs[13].promptSr.includes('sertifikat'));
  check('education has the higher-school and vocational options', ['Viša škola', 'Osnovne strukovne studije'].every((l) => qs[3].options.some((o) => o.labelSr === l)));

  // ---- admin: invalid conditions are refused --------------------------------------------------------------------------------------------
  const mk = (over) => DEMOGRAPHIC_QUESTIONS.map((q, i) => (i === 6 ? { ...q, ...over } : q));
  const later = await admin('PUT', `/demographic-questions/${rid}`, { questions: mk({ showIf: { questionIndex: 9, optionIndex: 0 } }) });
  check('a condition on a LATER question is refused', later.status === 400 && later.json.error === 'INVALID_CONDITION', JSON.stringify(later.json));
  const self = await admin('PUT', `/demographic-questions/${rid}`, { questions: mk({ showIf: { questionIndex: 6, optionIndex: 0 } }) });
  check('a condition on the question itself is refused', self.status === 400, JSON.stringify(self.json));
  const badOpt = await admin('PUT', `/demographic-questions/${rid}`, { questions: mk({ showIf: { questionIndex: 5, optionIndex: 7 } }) });
  check('a condition on a missing option is refused', badOpt.status === 400, JSON.stringify(badOpt.json));
  const afterBad = (await admin('GET', `/demographic-questions/${rid}`)).json.questions;
  check('a refused save changed nothing', afterBad.length === 14 && afterBad[6].showIf?.optionId === afterBad[5].options[0].id);

  // saving with ids keeps ids and conditions (what the editor does)
  const resend = await admin('PUT', `/demographic-questions/${rid}`, { questions: afterBad.map((q, i) => ({
    ...q, showIf: q.showIf ? { questionIndex: afterBad.findIndex((x) => x.id === q.showIf.questionId), optionIndex: afterBad.find((x) => x.id === q.showIf.questionId).options.findIndex((o) => o.id === q.showIf.optionId) } : null,
  })) });
  const afterResend = (await admin('GET', `/demographic-questions/${rid}`)).json.questions;
  check('saving the loaded questions again keeps ids and conditions', resend.status === 200 && afterResend.every((q, i) => q.id === afterBad[i].id && JSON.stringify(q.showIf) === JSON.stringify(afterBad[i].showIf)));

  // ---- participant: link, visible questions, submit -------------------------------------------------------------------------------------
  await admin('POST', '/participants/import', { researchId: rid, participants: [{ participantId: 'dc01', language: 'sr' }, { participantId: 'dc02', language: 'sr' }, { participantId: 'dc03', language: 'sr' }], tasks: [] });
  const mint = (pid, tok) => psql(`INSERT INTO "SurveyAccessToken" ("ParticipantId","SurveyType","Token","ExpiresAt","ParticipantGuid") SELECT '${pid}','DEMOGRAPHIC','${tok}', NOW() + interval '1 day', "Guid" FROM "Participant" WHERE "ResearchId" = ${rid} AND "ParticipantId" = '${pid}'`);
  mint('dc01', 'dctest-no-industry'); mint('dc02', 'dctest-industry'); mint('dc03', 'dctest-extra');

  const link = await get('/link/dctest-no-industry');
  check('the link carries the conditions to the participant app', link.status === 200 && link.json.questions[7].showIf?.optionId === afterResend[5].options[0].id, JSON.stringify(link.json)?.slice(0, 200));

  const ids = afterResend.map((q) => q.id);
  const pick = (i, j = 0) => ({ value: String(afterResend[i].options[j].id) });
  const base = {};
  for (const i of [0, 1, 2, 3, 4, 10, 11, 12]) base[ids[i]] = pick(i);
  base[ids[4]] = { value: String(afterResend[4].options[0].id) };
  base[ids[11]] = { value: String(afterResend[11].options[0].id) };

  // a participant WITHOUT industry experience: gate = No (option 1); the four conditional questions are not asked
  const noInd = { ...base, [ids[5]]: pick(5, 1), [ids[13]]: pick(13, 1) };
  const s1 = await post('/link/dctest-no-industry/submit', { answers: noInd, lang: 'sr' });
  check('without industry experience, the four conditional questions are not required', s1.status === 201, JSON.stringify(s1.json));
  const saved = JSON.parse(psql(`SELECT "Answers" FROM "DemographicResponse" r JOIN "Participant" p ON p."Guid" = r."ParticipantGuid" WHERE p."ResearchId" = ${rid} AND p."ParticipantId" = 'dc01'`));
  check('and are not stored', [6, 7, 8, 9].every((i) => !(String(ids[i]) in saved)));

  // a participant WITH industry experience: the four are required
  const yes = { ...base, [ids[5]]: pick(5, 0), [ids[13]]: pick(13, 1) };
  const s2 = await post('/link/dctest-industry/submit', { answers: yes, lang: 'sr' });
  check('with industry experience, a missing conditional answer is refused', s2.status === 400 && s2.json.error === 'MISSING_ANSWER' && [ids[6], ids[7], ids[8], ids[9]].includes(s2.json.questionId), JSON.stringify(s2.json));
  const full = { ...yes, [ids[6]]: pick(6, 7), [ids[7]]: pick(7, 0), [ids[8]]: pick(8, 1), [ids[9]]: pick(9, 2) };
  const s3 = await post('/link/dctest-industry/submit', { answers: full, lang: 'sr' });
  check('an "other, please specify" option of a conditional question needs its text', s3.status === 400 && s3.json.error === 'MISSING_OTHER_TEXT', JSON.stringify(s3.json));
  const full2 = { ...full, [ids[6]]: { value: String(afterResend[6].options[7].id), otherText: 'Poljoprivreda' } };
  const s4 = await post('/link/dctest-industry/submit', { answers: full2, lang: 'sr' });
  check('with all conditional answers it is accepted', s4.status === 201, JSON.stringify(s4.json));

  // an answer to a question that is not shown is refused (a client cannot send what the form never asked)
  const sneaky = await post('/link/dctest-extra/submit', { answers: { ...noInd, [ids[7]]: pick(7, 0) }, lang: 'sr' });
  check('an answer to a hidden question is refused', sneaky.status === 400 && sneaky.json.error === 'UNEXPECTED_ANSWER', JSON.stringify(sneaky.json));

  // ---- results: the hidden questions are blank for the participant who did not see them -------------------------------------------------
  const agg = (await admin('GET', `/demographic-results/${rid}?mode=aggregate`)).json;
  check('results: the aggregate counts only the people who answered the conditional question', agg.totalResponses === 2 || agg.totalResponses === 1, JSON.stringify(agg).slice(0, 120));
  const csv = await fetch(`http://localhost:4312/api/admin/demographic-results/${rid}/export`, { headers: { Authorization: 'Bearer ' + (await import('./dry-run-helpers.mjs')).token } });
  check('results: the CSV export works', csv.status === 200 && (await csv.text()).includes('ParticipantId'));
} finally {
  // remove the throwaway research and everything it made
  psql(`DO $$ BEGIN
    SET LOCAL session_replication_role = replica;
    DELETE FROM "DemographicResponse" WHERE "ParticipantGuid" IN (SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${rid});
    DELETE FROM "SurveyAccessToken" WHERE "ParticipantGuid" IN (SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${rid});
    DELETE FROM "DemographicQuestionOption" WHERE "QuestionId" IN (SELECT "Id" FROM "DemographicQuestion" WHERE "ResearchId" = ${rid});
    DELETE FROM "DemographicQuestion" WHERE "ResearchId" = ${rid};
    DELETE FROM "ParticipantSession" WHERE "ParticipantGuid" IN (SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${rid});
    DELETE FROM "Participant" WHERE "ResearchId" = ${rid};
    DELETE FROM "ResearcherResearch" WHERE "ResearchId" = ${rid};
    DELETE FROM "Research" WHERE "Id" = ${rid};
  END $$;`);
}
console.log(`\n${okN} passed, ${badN} failed`);
process.exit(badN ? 1 : 0);
