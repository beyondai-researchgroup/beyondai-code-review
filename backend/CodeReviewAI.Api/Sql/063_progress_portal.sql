-- Participant progress page ("portal"): an opt-in, per research. A PROTOCOL research that switches it on mails the participant only the
-- consent form and, after consent, ONE message with a button to their own page of steps. Additive and idempotent.
ALTER TABLE "Research" ADD COLUMN IF NOT EXISTS "UseProgressPortal" BOOLEAN NOT NULL DEFAULT FALSE;

-- One long-lived personal token per participant (like the CODE_REVIEW link, it effectively never expires).
CREATE TABLE IF NOT EXISTS "ParticipantPortalLink" (
  "Id"              SERIAL PRIMARY KEY,
  "Token"           VARCHAR(64) NOT NULL UNIQUE,
  "ParticipantGuid" UUID NOT NULL UNIQUE REFERENCES "Participant"("Guid") ON DELETE CASCADE,
  "CreatedAt"       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "MailedAt"        TIMESTAMPTZ
);
