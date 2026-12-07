-- Termini za slobodno upisivanje (BookingSlot) povezani sa eksperimentalnim sesijama i kalendarom.
-- Aditivno i idempotentno. Svaki BookingSlot ima "ogledalo": SessionSlot (publika PARTICIPANT) u eksperimentalnoj sesiji tog dana,
-- a njegovi prisutni su ispitanici sa aktivnom rezervacijom. Rezervacije ostaju jedini izvor istine; ogledalo usklađuje
-- server/booking/mirror.mjs u admin portalu (aplikacija za zakazivanje se ne menja).

-- Naslov termina za upis (obavezan pri pravljenju); postaje naziv eksperimentalne sesije tog dana. Stari termini ga nemaju (koristi se naziv koraka).
ALTER TABLE "BookingSlot" ADD COLUMN IF NOT EXISTS "Title" VARCHAR(150);

-- Oznaka "ovim terminom se upravlja na stranici Zakazivanje". Brisanje termina za upis briše i ogledalo.
ALTER TABLE "SessionSlot"
  ADD COLUMN IF NOT EXISTS "BookingSlotId" INTEGER REFERENCES "BookingSlot"("Id") ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS "UX_SessionSlot_BookingSlot" ON "SessionSlot" ("BookingSlotId") WHERE "BookingSlotId" IS NOT NULL;

-- Dan koji je platforma sama napravila za termine za upis (ručno pravljene sesije se ne ograničavaju).
ALTER TABLE "ExperimentalSession"
  ADD COLUMN IF NOT EXISTS "CreatedFromBooking" BOOLEAN NOT NULL DEFAULT FALSE;
-- Najviše jedan automatski dan po istraživanju, datumu i grupi: istovremeno usklađivanje ne pravi duplikate.
CREATE UNIQUE INDEX IF NOT EXISTS "UX_ExperimentalSession_BookingDay"
  ON "ExperimentalSession" ("ResearchId", "SessionDate", (COALESCE("GroupId", 0)))
  WHERE "CreatedFromBooking";
