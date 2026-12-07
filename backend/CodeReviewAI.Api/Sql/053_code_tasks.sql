-- Programmer tasks (2026-11): a participant completes a C# console program in the browser (code-andrejkatin app), runs it and hands
-- it in. The researcher defines templates per group x task slot (like SheetWorkbook). Additive and idempotent.
--   CodeTemplate     one task definition (instructions, starter code with Main, limits)
--   CodeAccessLink   a participant's magic link (own token table, SurveyAccessToken's CHECK is not touched)
--   CodeEntry        a participant's work: code, status, timing, statistics, AI review
--   CodeEvent        telemetry (runs, pastes, focus changes ...)
--   CodeSnapshot     the code at points in time

ALTER TABLE "Research" ADD COLUMN IF NOT EXISTS "UsesCode" BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS "CodeTemplate" (
  "Id"               SERIAL PRIMARY KEY,
  "ResearchId"       INTEGER NOT NULL REFERENCES "Research"("Id") ON DELETE CASCADE,
  "GroupId"          INTEGER REFERENCES "ResearchGroup"("Id") ON DELETE CASCADE,
  "ResearchTaskId"   INTEGER REFERENCES "ResearchTask"("Id") ON DELETE CASCADE,
  "Label"            VARCHAR(150) NOT NULL,
  "Language"         VARCHAR(20) NOT NULL DEFAULT 'csharp',
  "Title"            VARCHAR(200),
  "InstructionsSr"   TEXT,
  "InstructionsEn"   TEXT,
  "StarterCode"      TEXT NOT NULL DEFAULT '',
  "TimeLimitSec"     INTEGER NOT NULL DEFAULT 10,
  "TimerMinutes"     INTEGER,
  "MinSubmitMinutes" INTEGER,
  "AllowPaste"       BOOLEAN NOT NULL DEFAULT TRUE,
  "UpdatedBy"        INTEGER REFERENCES "Researcher"("Id") ON DELETE SET NULL,
  "UpdatedAt"        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "CreatedAt"        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "CodeTemplate_Language_check" CHECK ("Language" IN ('csharp')),
  CONSTRAINT "CodeTemplate_TimeLimit_check" CHECK ("TimeLimitSec" BETWEEN 1 AND 60),
  CONSTRAINT "CodeTemplate_Timer_check" CHECK ("TimerMinutes" IS NULL OR "TimerMinutes" BETWEEN 1 AND 480),
  CONSTRAINT "CodeTemplate_MinSubmit_check" CHECK ("MinSubmitMinutes" IS NULL OR "MinSubmitMinutes" BETWEEN 1 AND 480)
);
-- one template per (research, group, task) slot; NULL group / task means "any"
CREATE UNIQUE INDEX IF NOT EXISTS "UX_CodeTemplate_Slot" ON "CodeTemplate" ("ResearchId", COALESCE("GroupId", 0), COALESCE("ResearchTaskId", 0));
CREATE INDEX IF NOT EXISTS "IX_CodeTemplate_Research" ON "CodeTemplate" ("ResearchId");

CREATE TABLE IF NOT EXISTS "CodeAccessLink" (
  "Token"           VARCHAR(64) PRIMARY KEY,
  "TemplateId"      INTEGER NOT NULL REFERENCES "CodeTemplate"("Id") ON DELETE CASCADE,
  "ParticipantGuid" UUID NOT NULL REFERENCES "Participant"("Guid") ON DELETE CASCADE,
  "ExpiresAt"       TIMESTAMPTZ NOT NULL,
  "StartedAt"       TIMESTAMPTZ,
  "CreatedAt"       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "UX_CodeAccessLink_Participant" UNIQUE ("ParticipantGuid")
);

CREATE TABLE IF NOT EXISTS "CodeEntry" (
  "Id"              SERIAL PRIMARY KEY,
  "TemplateId"      INTEGER NOT NULL REFERENCES "CodeTemplate"("Id") ON DELETE CASCADE,
  "ParticipantGuid" UUID NOT NULL REFERENCES "Participant"("Guid") ON DELETE CASCADE,
  "Code"            TEXT NOT NULL DEFAULT '',
  "Status"          VARCHAR(10) NOT NULL DEFAULT 'DRAFT',
  "SubmittedAt"     TIMESTAMPTZ,
  "IsTimedOut"      BOOLEAN NOT NULL DEFAULT FALSE,
  "Stats"           JSONB NOT NULL DEFAULT '{}'::jsonb,
  "AiReview"        TEXT,
  "UpdatedAt"       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "CodeEntry_Status_check" CHECK ("Status" IN ('DRAFT', 'SUBMITTED')),
  CONSTRAINT "UX_CodeEntry_Participant" UNIQUE ("ParticipantGuid")
);
CREATE INDEX IF NOT EXISTS "IX_CodeEntry_Template" ON "CodeEntry" ("TemplateId");

CREATE TABLE IF NOT EXISTS "CodeEvent" (
  "Id"      BIGSERIAL PRIMARY KEY,
  "EntryId" INTEGER NOT NULL REFERENCES "CodeEntry"("Id") ON DELETE CASCADE,
  "At"      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "Type"    VARCHAR(30) NOT NULL,
  "Data"    JSONB
);
CREATE INDEX IF NOT EXISTS "IX_CodeEvent_Entry" ON "CodeEvent" ("EntryId", "At");

CREATE TABLE IF NOT EXISTS "CodeSnapshot" (
  "Id"      BIGSERIAL PRIMARY KEY,
  "EntryId" INTEGER NOT NULL REFERENCES "CodeEntry"("Id") ON DELETE CASCADE,
  "At"      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "Code"    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS "IX_CodeSnapshot_Entry" ON "CodeSnapshot" ("EntryId", "At");
