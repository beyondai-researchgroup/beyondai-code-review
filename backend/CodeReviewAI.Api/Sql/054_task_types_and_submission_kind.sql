-- Task types become the one place a research's task is defined (2026-11): PR_REVIEW, GOOGLE_FORMS, GENERIC, SHEETS, CODING.
-- Additive and idempotent.
--   1. PROTOCOL researches whose experiment step is a sheets / programmer task now also carry that TaskType (their UsesSheets /
--      UsesCode flags stay, they keep gating the menu and the apps).
--   2. A generic task chooses what the participant hands in: a file (the existing format selection), a text answer, a link, or
--      nothing (read and confirm).
UPDATE "Research" r SET "TaskType" = 'SHEETS'
WHERE r."FlowMode" = 'PROTOCOL' AND r."TaskType" <> 'SHEETS'
  AND EXISTS (SELECT 1 FROM "ResearchProtocolStep" s WHERE s."ResearchId" = r."Id" AND s."StepType" = 'EXPERIMENT' AND s."Config"->>'taskKind' = 'SHEETS');
UPDATE "Research" r SET "TaskType" = 'CODING'
WHERE r."FlowMode" = 'PROTOCOL' AND r."TaskType" <> 'CODING'
  AND EXISTS (SELECT 1 FROM "ResearchProtocolStep" s WHERE s."ResearchId" = r."Id" AND s."StepType" = 'EXPERIMENT' AND s."Config"->>'taskKind' = 'CODING');

ALTER TABLE "GenericTask" ADD COLUMN IF NOT EXISTS "SubmissionType" VARCHAR(10) NOT NULL DEFAULT 'FILE';
DO $$ BEGIN
  ALTER TABLE "GenericTask" ADD CONSTRAINT "GenericTask_SubmissionType_check" CHECK ("SubmissionType" IN ('FILE', 'TEXT', 'LINK', 'NONE'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "GenericTaskSubmission" ADD COLUMN IF NOT EXISTS "TextAnswer" TEXT;
ALTER TABLE "GenericTaskSubmission" ADD COLUMN IF NOT EXISTS "LinkUrl" TEXT;
