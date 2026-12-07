-- 061_lab_review_release.sql
-- Laboratory design: after the guided baseline the participant does NOT go straight to the review. The researcher lets them start
-- from the participant page ("Pusti na review"), which sets ReviewReleasedAt. Until then the Code Review app shows a waiting screen.
-- Purely additive and idempotent; nothing changes for a research without the lab design (the columns are only read for it).
ALTER TABLE "ParticipantSession" ADD COLUMN IF NOT EXISTS "ReviewReleasedAt" TIMESTAMPTZ;
ALTER TABLE "ParticipantSession" ADD COLUMN IF NOT EXISTS "ReviewReleasedBy" INT;
