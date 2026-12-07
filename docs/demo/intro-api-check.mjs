// Starts the Intro review of a lab participant through the real backend (GitHub is reached): checks start-review works for the Intro (session 1,
// SequenceOrder 0) without touching the EEG recorder. Throwaway participant qa07.
import { admin, psql, purgeParticipant } from './dry-run-helpers.mjs';
const RID = 343;
purgeParticipant(RID, 'qa07');
await admin('POST', '/participants/import', { researchId: RID, participants: [{ participantId: 'qa07', email: 'qa07@example.test', language: 'sr', group: 'Demo' }], tasks: [] });
const g = psql(`SELECT "Guid" FROM "Participant" WHERE "ResearchId" = ${RID} AND "ParticipantId" = 'qa07'`);
psql(`UPDATE "Participant" SET "ConsentGivenAt" = NOW() WHERE "Guid" = '${g}'`);
psql(`INSERT INTO "ParticipantSession" ("ParticipantId","ParticipantGuid","ResearchId","SessionId","SequenceOrder","OpenedAt") VALUES ('qa07','${g}',${RID},1,0,NOW()),('qa07','${g}',${RID},4,1,NOW())`);
psql(`INSERT INTO "SurveyAccessToken" ("ParticipantId","Token","ParticipantGuid","SurveyType","ExpiresAt") VALUES ('qa07','qa07-cr','${g}','CODE_REVIEW', NOW() + INTERVAL '30 days')`);
const post = async (url, body) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, json: j }; };
const login = await post('http://localhost:5000/api/study/link-login', { token: 'qa07-cr' });
console.log('login', login.status, JSON.stringify(login.json).slice(0, 200));
const start = await post('http://localhost:5000/api/study/start-review', { participantId: 'qa07', reviewMode: 'Ai', lang: 'sr', linkToken: 'qa07-cr' });
console.log('start-review', start.status, JSON.stringify(start.json).slice(0, 300));
console.log('Intro row BaselineStartedAt (must stay NULL):', psql(`SELECT COALESCE("BaselineStartedAt"::text,'NULL') FROM "ParticipantSession" WHERE "ParticipantGuid" = '${g}' AND "SequenceOrder" = 0`));
purgeParticipant(RID, 'qa07');
