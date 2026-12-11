-- 068_signal_check.sql
-- Laboratory design: before the guided instrument setup ("baseline") the participant first sees a signal check page, two head diagrams
-- with the live contact quality and EEG quality of each electrode, while the device is put on. When the signal is stable the researcher
-- presses "Nastavi" (on the participant's screen) and the instrument setup start screen follows. SignalCheckDoneAt is that moment.
-- It applies to the first session of the lab day (the Intro, or session 1 when there is no Intro) and to session 2.
-- Purely additive and idempotent; a session without the lab design never reads it. The lab sync (admin lab-sync) compares every column of
-- ParticipantSession, so apply this to Neon (after a backup) BEFORE the next "Prenesi u Neon".
ALTER TABLE "ParticipantSession" ADD COLUMN IF NOT EXISTS "SignalCheckDoneAt" TIMESTAMPTZ;
