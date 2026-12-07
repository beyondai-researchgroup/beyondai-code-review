-- Korak protokola "Materijal": uvodni video + PDF koji učesnik pregleda pre zadatka (2026-11). Aditivno i idempotentno.

-- Novi tip koraka u listi dozvoljenih.
ALTER TABLE "ResearchProtocolStep" DROP CONSTRAINT IF EXISTS "ResearchProtocolStep_StepType_check";
ALTER TABLE "ResearchProtocolStep" ADD CONSTRAINT "ResearchProtocolStep_StepType_check" CHECK ("StepType" IN
  ('CONSENT','DEMOGRAPHIC','QUESTIONNAIRE','REI40','BIGFIVE','NASA_TLX','EXTERNAL_LINK','MESSAGE','MANUAL','EXPERIMENT','SLOT_BOOKING','MATERIAL'));

-- PDF koraka (jedan po koraku). Sam fajl je mali tekstualni materijal, pa ide direktno u bazu kao i PDF zadatka.
CREATE TABLE IF NOT EXISTS "ProtocolStepFile" (
  "Id"          SERIAL PRIMARY KEY,
  "StepId"      INTEGER      NOT NULL UNIQUE REFERENCES "ResearchProtocolStep"("Id") ON DELETE CASCADE,
  "Filename"    VARCHAR(255) NOT NULL,
  "ContentType" VARCHAR(100) NOT NULL DEFAULT 'application/pdf',
  "FileContent" BYTEA        NOT NULL,
  "FileSize"    INTEGER      NOT NULL,
  "UpdatedAt"   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Šta je učesnik uradio sa materijalom: koliko je video gledao, da li je stigao do kraja i da li je otvorio PDF.
CREATE TABLE IF NOT EXISTS "MaterialProgress" (
  "Id"              SERIAL PRIMARY KEY,
  "ParticipantGuid" UUID    NOT NULL REFERENCES "Participant"("Guid") ON DELETE CASCADE,
  "StepId"          INTEGER NOT NULL REFERENCES "ResearchProtocolStep"("Id") ON DELETE CASCADE,
  "WatchedSeconds"  INTEGER,
  "VideoEnded"      BOOLEAN NOT NULL DEFAULT FALSE,
  "PdfOpened"       BOOLEAN NOT NULL DEFAULT FALSE,
  "CompletedAt"     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "UX_MaterialProgress" UNIQUE ("ParticipantGuid", "StepId")
);
