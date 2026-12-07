BEGIN;
INSERT INTO "Research" ("Name","FlowMode","ConsentPortalActive","UsesEeg","EegDeviceType","UsesConsentForm")
VALUES ('ZZ Layout video (privremeno)','CLASSIC',TRUE,FALSE,NULL,FALSE);
INSERT INTO "ResearchPrConfig" ("ResearchId","GitHubOwner","GitHubRepo","GitHubPrNumber","GitHubToken","IsActive","Label","IsIntro")
SELECT r."Id",'beyondai-researchgroup','TokenPaymentSystemSolution',2,(SELECT "GitHubToken" FROM "ResearchPrConfig" WHERE "Id"=1),TRUE,'Layout PR-2',FALSE
FROM "Research" r WHERE r."Name"='ZZ Layout video (privremeno)';
INSERT INTO "Participant" ("ParticipantId","ResearchId","Language","IsTestParticipant","TestFixedSessionId")
SELECT v.pid, r."Id",'sr',TRUE,v.sid FROM "Research" r, (VALUES ('lay-report',3),('lay-ai',4)) v(pid,sid) WHERE r."Name"='ZZ Layout video (privremeno)';
INSERT INTO "ParticipantSession" ("ParticipantId","SessionId","IsFinished","ResearchId","SequenceOrder","PrConfigId")
SELECT v.pid,v.sid,FALSE,r."Id",1,c."Id" FROM "Research" r JOIN "ResearchPrConfig" c ON c."ResearchId"=r."Id", (VALUES ('lay-report',3),('lay-ai',4)) v(pid,sid) WHERE r."Name"='ZZ Layout video (privremeno)';
INSERT INTO "SurveyAccessToken" ("ParticipantId","SurveyType","Token","ExpiresAt")
VALUES ('lay-report','CODE_REVIEW','layREP-4k8m2q7x1c5v9b3n6z0a','2126-01-01'),('lay-ai','CODE_REVIEW','layAI-7d2j5n8w1p4r6t9y3u0e','2126-01-01');
COMMIT;
