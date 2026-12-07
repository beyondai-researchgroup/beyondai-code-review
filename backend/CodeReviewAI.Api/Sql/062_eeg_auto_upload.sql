-- 062_eeg_auto_upload.sql
-- The EEG recorder on the lab laptop can upload each session's CSV by itself (a second copy next to the local file, the "double-check").
-- Source says where the stored copy came from, Sha256 is the hash the recorder computed over the local file and the server verified.
-- Purely additive and idempotent; a manual upload from the participant page stays as it was and resets both fields.
ALTER TABLE "EegRecording" ADD COLUMN IF NOT EXISTS "Source" VARCHAR(10) NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "EegRecording" ADD COLUMN IF NOT EXISTS "Sha256" VARCHAR(64);
DO $$ BEGIN
  ALTER TABLE "EegRecording" ADD CONSTRAINT "EegRecording_Source_check" CHECK ("Source" IN ('MANUAL','AUTO'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
