-- Laboratorijske review sesije u PROTOCOL istraživanju (2026-11). Aditivno i idempotentno.
-- Istraživač otvara svaku review sesiju iz admina (OpenedAt), pre sesije se snima vođeni baseline (5 faza), a AI uslov se
-- beleži uz svaku poruku (model, verzija prompta). Klasična istraživanja (1, 10, 90) ništa od ovoga ne čitaju.

-- Kad je istraživač otvorio sesiju i ko; kad je baseline te sesije počeo i završen.
ALTER TABLE "ParticipantSession" ADD COLUMN IF NOT EXISTS "OpenedAt" TIMESTAMPTZ;
ALTER TABLE "ParticipantSession" ADD COLUMN IF NOT EXISTS "OpenedBy" INTEGER REFERENCES "Researcher"("Id") ON DELETE SET NULL;
ALTER TABLE "ParticipantSession" ADD COLUMN IF NOT EXISTS "BaselineStartedAt" TIMESTAMPTZ;
ALTER TABLE "ParticipantSession" ADD COLUMN IF NOT EXISTS "BaselineDoneAt" TIMESTAMPTZ;

-- Faze baseline-a po sesiji: oči otvorene, oči zatvorene, pauza, čitanje u tišini, prekucavanje teksta (po 60 s).
CREATE TABLE IF NOT EXISTS "SessionBaselinePhase" (
  "Id"              SERIAL PRIMARY KEY,
  "ParticipantId"   TEXT        NOT NULL,
  "ParticipantGuid" UUID        NOT NULL REFERENCES "Participant"("Guid") ON DELETE CASCADE,
  "SessionId"       INTEGER     NOT NULL REFERENCES "Sessions"("Id"),
  "Phase"           VARCHAR(20) NOT NULL,
  "StartedAt"       TIMESTAMPTZ NOT NULL,
  "EndedAt"         TIMESTAMPTZ,
  "TypedChars"      INTEGER,
  CONSTRAINT "SessionBaselinePhase_Phase_CHK" CHECK ("Phase" IN ('EYES_OPEN','EYES_CLOSED','REST','READING','TYPING')),
  CONSTRAINT "SessionBaselinePhase_UQ" UNIQUE ("ParticipantGuid", "SessionId", "Phase")
);
DROP TRIGGER IF EXISTS trg_set_participant_guid ON "SessionBaselinePhase";
CREATE TRIGGER trg_set_participant_guid BEFORE INSERT ON "SessionBaselinePhase" FOR EACH ROW EXECUTE FUNCTION set_participant_guid();

-- AI uslov: koji je model odgovorio, sa kojom verzijom prompta, koliko je trajalo i koliko je tokena potrošeno.
ALTER TABLE "ChatMessage" ADD COLUMN IF NOT EXISTS "Model" VARCHAR(100);
ALTER TABLE "ChatMessage" ADD COLUMN IF NOT EXISTS "PromptVersion" VARCHAR(40);
ALTER TABLE "ChatMessage" ADD COLUMN IF NOT EXISTS "LatencyMs" INTEGER;
ALTER TABLE "ChatMessage" ADD COLUMN IF NOT EXISTS "InputTokens" INTEGER;
ALTER TABLE "ChatMessage" ADD COLUMN IF NOT EXISTS "OutputTokens" INTEGER;

-- Isključen učesnik (loš EEG, tehnički problem, povlačenje): ne ulazi u raspodelu sekvenci ni u izvoz za analizu.
ALTER TABLE "Participant" ADD COLUMN IF NOT EXISTS "ExcludedAt" TIMESTAMPTZ;
ALTER TABLE "Participant" ADD COLUMN IF NOT EXISTS "ExclusionReason" VARCHAR(300);
