-- Code Review timer that does not stop the participant: at zero the timer turns red and keeps counting into the minus, nothing is submitted.
-- FALSE (the default) keeps the old behaviour (at zero the entered decision is saved automatically), so no existing research changes.
ALTER TABLE "Research" ADD COLUMN IF NOT EXISTS "TimerCodeReviewContinues" BOOLEAN NOT NULL DEFAULT FALSE;
