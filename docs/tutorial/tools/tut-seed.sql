BEGIN;
INSERT INTO "Research" ("Name","FlowMode","ConsentPortalActive","UsesEeg","EegDeviceType","UsesConsentForm")
VALUES ('ZZ Tutorial (privremeno)','CLASSIC',TRUE,FALSE,NULL,FALSE);
INSERT INTO "ResearchPrConfig" ("ResearchId","GitHubOwner","GitHubRepo","GitHubPrNumber","GitHubToken","IsActive","Label","IsIntro")
SELECT r."Id",'beyondai-researchgroup','TokenPaymentSystemSolution',2,(SELECT "GitHubToken" FROM "ResearchPrConfig" WHERE "Id"=1),TRUE,'Tutorial PR-2',FALSE
FROM "Research" r WHERE r."Name"='ZZ Tutorial (privremeno)';
INSERT INTO "Participant" ("ParticipantId","ResearchId","Language","IsTestParticipant","TestFixedSessionId")
SELECT v.pid, r."Id",'sr',TRUE,v.sid FROM "Research" r, (VALUES ('demo-ai',2),('demo-hybrid',4)) v(pid,sid) WHERE r."Name"='ZZ Tutorial (privremeno)';
INSERT INTO "ParticipantSession" ("ParticipantId","SessionId","IsFinished","ResearchId","SequenceOrder","PrConfigId")
SELECT v.pid,v.sid,FALSE,r."Id",1,c."Id" FROM "Research" r JOIN "ResearchPrConfig" c ON c."ResearchId"=r."Id", (VALUES ('demo-ai',2),('demo-hybrid',4)) v(pid,sid) WHERE r."Name"='ZZ Tutorial (privremeno)';
COMMIT;

-- Pristup preko linka iz mejla (video): CODE_REVIEW tokeni za 901 (AI) i 902 (Hybrid)
INSERT INTO "SurveyAccessToken" ("ParticipantId","SurveyType","Token","ExpiresAt")
VALUES ('901','CODE_REVIEW','tutAI-9f3k2m7q4x8c1z5b6n0v2a9d', now() + interval '100 years'),
       ('902','CODE_REVIEW','tutHY-7d2j5n8w1p4r6t9y3u0e5h2k', now() + interval '100 years');
