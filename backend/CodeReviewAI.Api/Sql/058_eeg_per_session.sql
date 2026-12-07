-- EEG snimak po sesiji (2026-11). Laboratorijski dizajn ima dva dolaska, svaki sa svojim snimkom (baseline + zadatak).
-- SessionId je id iz tabele Sessions (2 = AI, 3 = Report, 4 = Hybrid); 0 je raniji snimak "jedan fajl po učesniku" (bez sesije).
-- Aditivno i idempotentno: postojeći redovi dobijaju 0 i ostaju kakvi su bili.
ALTER TABLE "EegRecording" ADD COLUMN IF NOT EXISTS "SessionId" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "EegRecording" DROP CONSTRAINT IF EXISTS "EegRecording_ParticipantGuid_key";
CREATE UNIQUE INDEX IF NOT EXISTS "UX_EegRecording_Participant_Session" ON "EegRecording" ("ParticipantGuid", "SessionId");
