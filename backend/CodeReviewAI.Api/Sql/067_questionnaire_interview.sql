-- Interview questionnaires: the researcher defines the questions and types the participant's answers in during a conversation
-- (a transcript). A questionnaire gets a kind (SURVEY = the participant fills it in, INTERVIEW = the researcher does), and a
-- response can be a draft until the researcher finishes the interview. Additive and idempotent; no row is changed.
ALTER TABLE "Questionnaire" ADD COLUMN IF NOT EXISTS "Kind" VARCHAR(20) NOT NULL DEFAULT 'SURVEY';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Questionnaire_Kind_check') THEN
    ALTER TABLE "Questionnaire" ADD CONSTRAINT "Questionnaire_Kind_check" CHECK ("Kind" IN ('SURVEY', 'INTERVIEW'));
  END IF;
END $$;

ALTER TABLE "QuestionnaireResponse" ADD COLUMN IF NOT EXISTS "IsDraft" BOOLEAN NOT NULL DEFAULT FALSE;
