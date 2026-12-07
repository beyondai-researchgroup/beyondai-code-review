-- Referentni pregled: jedna osoba pregleda više PR-ova redom, svaki sama pokreće (2026-12). Aditivno i idempotentno.
-- Pregledi su ključani sa (ParticipantGuid, SessionId), a SessionId je FK ka Sessions (1-4). Zato po jedan "slot" u Sessions za svaki PR
-- reda (11 do 20), a mod i PR dolaze iz ParticipantSession. Nijedan postojeći ključ se ne menja; redovi bez ReviewMode rade kao do sada.

INSERT INTO "Sessions" ("Id", "Name")
SELECT 10 + n, 'Referentni pregled ' || n FROM generate_series(1, 10) AS n
ON CONFLICT DO NOTHING;

-- Mod pregleda tog reda (AI = samo chat, REPORT = dokumentacija, HYBRID = dokumentacija + AI chat, "AI mode"); NULL = običan red.
ALTER TABLE "ParticipantSession" ADD COLUMN IF NOT EXISTS "ReviewMode" VARCHAR(10);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ParticipantSession_ReviewMode_CHK') THEN
    ALTER TABLE "ParticipantSession" ADD CONSTRAINT "ParticipantSession_ReviewMode_CHK" CHECK ("ReviewMode" IS NULL OR "ReviewMode" IN ('AI', 'REPORT', 'HYBRID'));
  END IF;
END $$;

-- Merenje: kad je PR prvi put prikazan, kad poslednji put, i koliko puta je učitan (prekinut pregled se učitava ponovo).
ALTER TABLE "ParticipantSession" ADD COLUMN IF NOT EXISTS "ReviewFirstStartedAt" TIMESTAMPTZ;
ALTER TABLE "ParticipantSession" ADD COLUMN IF NOT EXISTS "ReviewStartedAt" TIMESTAMPTZ;
ALTER TABLE "ParticipantSession" ADD COLUMN IF NOT EXISTS "ReviewAttempts" INTEGER NOT NULL DEFAULT 0;
