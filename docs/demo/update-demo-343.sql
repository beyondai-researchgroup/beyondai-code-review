-- Applies the corrections requested during the live demo preparation to the EXISTING demo research (343), keeping the participant's progress:
--  * consent text and demographic questionnaire copied from "BeyondAI - Pilot research" (90)
--  * new step order and mails: Intro material + NASA-TLX in one mail, the three questionnaires optional but required before the sessions
--  * the research uses the EEG device
-- Run: docker exec -i beyondai-protocol-pg psql -U postgres -d beyondai_dev -v ON_ERROR_STOP=1 < update-demo-343.sql
BEGIN;

-- consent: the pilot's sections and checkbox text
DELETE FROM "ConsentSection" WHERE "ResearchId" = 343;
INSERT INTO "ConsentSection" ("ResearchId","SortOrder","TitleSr","TitleEn","BodySr","BodyEn")
SELECT 343, "SortOrder", "TitleSr", "TitleEn", "BodySr", "BodyEn" FROM "ConsentSection" WHERE "ResearchId" = 90 ORDER BY "SortOrder";
UPDATE "Research" SET
  "ConsentCheckboxTextSr" = (SELECT "ConsentCheckboxTextSr" FROM "Research" WHERE "Id" = 90),
  "ConsentCheckboxTextEn" = (SELECT "ConsentCheckboxTextEn" FROM "Research" WHERE "Id" = 90),
  "UsesEeg" = TRUE, "EegDeviceType" = 'Emotiv Insight 5'
WHERE "Id" = 343;

-- demographic questionnaire: the pilot's questions and options
DELETE FROM "DemographicQuestionOption" WHERE "QuestionId" IN (SELECT "Id" FROM "DemographicQuestion" WHERE "ResearchId" = 343);
DELETE FROM "DemographicQuestion" WHERE "ResearchId" = 343;
DO $$
DECLARE q RECORD; newId int;
BEGIN
  FOR q IN SELECT * FROM "DemographicQuestion" WHERE "ResearchId" = 90 ORDER BY "SortOrder" LOOP
    INSERT INTO "DemographicQuestion" ("ResearchId","SortOrder","QuestionType","PromptSr","PromptEn")
    VALUES (343, q."SortOrder", q."QuestionType", q."PromptSr", q."PromptEn") RETURNING "Id" INTO newId;
    INSERT INTO "DemographicQuestionOption" ("QuestionId","SortOrder","LabelSr","LabelEn","IsOtherSpecify")
    SELECT newId, "SortOrder", "LabelSr", "LabelEn", "IsOtherSpecify" FROM "DemographicQuestionOption" WHERE "QuestionId" = q."Id";
  END LOOP;
END $$;

-- protocol: order, configuration and mail texts (step ids: 100 consent, 101 booking 1, 102 demographic, 103 REI, 104 Big Five, 105 material, 106 NASA-TLX, 107 sessions, 108 booking 2)
UPDATE "ResearchProtocolStep" SET "SortOrder" = CASE "Id"
  WHEN 100 THEN 0 WHEN 101 THEN 1 WHEN 105 THEN 2 WHEN 106 THEN 3 WHEN 102 THEN 4 WHEN 103 THEN 5 WHEN 104 THEN 6 WHEN 107 THEN 7 WHEN 108 THEN 8 END
WHERE "ResearchId" = 343;

UPDATE "ResearchProtocolStep" SET
  "TitleSr" = 'Uvodni materijal', "TitleEn" = 'Introduction material',
  "Config" = "Config" - 'doneWithNext' || '{"bundleWithNext": true}'::jsonb,
  "EmailMessageSr" = 'Pre prve sesije pogledajte uvodni materijal: kratak video i PDF uputstvo o aplikaciji za pregled koda. Sve se nalazi na jednoj stranici.',
  "EmailMessageEn" = 'Before the first session, go through the introduction material: a short video and a PDF guide to the code review application. Everything is on one page.'
WHERE "Id" = 105;

UPDATE "ResearchProtocolStep" SET
  "TitleSr" = 'NASA-TLX skala (Intro sesija)', "TitleEn" = 'NASA-TLX scale (Intro session)',
  "Config" = '{"bundleWithNext": true}'::jsonb,
  "EmailMessageSr" = E'Ukoliko Vam je sve jasno, neophodno je da popunite NASA-TLX skalu za uvodni segment.\nNapomena: NASA-TLX skalu na ovom mestu popunjavate samo za Intro sesiju.',
  "EmailMessageEn" = E'If everything is clear, you need to fill in the NASA-TLX scale for the introduction segment.\nNote: here you fill in the NASA-TLX scale only for the Intro session.'
WHERE "Id" = 106;

UPDATE "ResearchProtocolStep" SET
  "Config" = '{"optional": true, "bundleWithNext": true}'::jsonb,
  "EmailMessageSr" = 'Pored toga popunite i tri kratka upitnika. Oni nisu uslov za nastavak, ali moraju biti popunjeni pre početka sesije.',
  "EmailMessageEn" = 'In addition, please fill in three short questionnaires. They do not hold up the next step, but they must be completed before the session starts.'
WHERE "Id" = 102;
UPDATE "ResearchProtocolStep" SET "Config" = '{"optional": true, "bundleWithNext": true, "sectionWithPrev": true}'::jsonb, "EmailMessageSr" = NULL, "EmailMessageEn" = NULL WHERE "Id" = 103;
UPDATE "ResearchProtocolStep" SET "Config" = '{"optional": true, "sectionWithPrev": true}'::jsonb, "EmailMessageSr" = NULL, "EmailMessageEn" = NULL WHERE "Id" = 104;

COMMIT;
