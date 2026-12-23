-- 069: one participant per e-mail address inside a research (2026-12-23).
--
-- The same student had been imported twice (once in the first file, again in a later one), which gave two participants with the same
-- address: one never accepted the (expired) consent invitation, the other did. The address is now unique per research, compared
-- case-insensitively and without surrounding spaces. Test participants are left out: several of them share the researcher's own address
-- on purpose. Participants without an address are not affected.
--
-- Run the duplicate merge FIRST (the index cannot be created while duplicates exist). Idempotent.

CREATE UNIQUE INDEX IF NOT EXISTS "UX_Participant_ResearchEmail"
  ON "Participant" ("ResearchId", LOWER(BTRIM("Email")))
  WHERE "Email" IS NOT NULL AND BTRIM("Email") <> '' AND "IsTestParticipant" IS NOT TRUE;
