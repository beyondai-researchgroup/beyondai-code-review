-- Comments (with one level of replies) on a session slot (termin). Replaces the single free-text note on the slot:
-- several researchers of the research can write and answer. Additive and idempotent.

CREATE TABLE IF NOT EXISTS "SessionSlotComment" (
  "Id"                 SERIAL PRIMARY KEY,
  "SlotId"             INTEGER NOT NULL REFERENCES "SessionSlot"("Id") ON DELETE CASCADE,
  "ParentId"           INTEGER REFERENCES "SessionSlotComment"("Id") ON DELETE CASCADE,
  "AuthorResearcherId" INTEGER REFERENCES "Researcher"("Id") ON DELETE SET NULL,
  "Body"               TEXT NOT NULL,
  "CreatedAt"          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "EditedAt"           TIMESTAMPTZ,
  CONSTRAINT "SessionSlotComment_Body_check" CHECK (char_length("Body") BETWEEN 1 AND 4000)
);
CREATE INDEX IF NOT EXISTS "IX_SessionSlotComment_Slot" ON "SessionSlotComment" ("SlotId", "CreatedAt");

-- One-time: an existing slot note becomes the first comment (no author: shown as an earlier note).
-- Only slots that have no comment yet, so re-running never duplicates it.
INSERT INTO "SessionSlotComment" ("SlotId", "AuthorResearcherId", "Body", "CreatedAt")
SELECT s."Id", NULL, LEFT(s."Notes", 4000), s."CreatedAt"
FROM "SessionSlot" s
WHERE s."Notes" IS NOT NULL AND BTRIM(s."Notes") <> ''
  AND NOT EXISTS (SELECT 1 FROM "SessionSlotComment" c WHERE c."SlotId" = s."Id");
