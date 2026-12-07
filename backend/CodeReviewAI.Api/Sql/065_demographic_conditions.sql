-- Conditional demographic questions (2026-12-02): a question can be shown only when the participant picked a given option of an
-- EARLIER single-choice question (e.g. "role" and "years of professional experience" only for people who have industry experience).
-- Additive and idempotent. A NULL value (every existing question) means "always shown", so nothing changes for the researches that
-- already have a questionnaire. ON DELETE SET NULL is only a safety net: the admin save re-sets every condition from its payload.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'DemographicQuestion' AND column_name = 'ShowIfOptionId') THEN
    ALTER TABLE "DemographicQuestion"
      ADD COLUMN "ShowIfOptionId" INTEGER NULL REFERENCES "DemographicQuestionOption"("Id") ON DELETE SET NULL;
  END IF;
END $$;
