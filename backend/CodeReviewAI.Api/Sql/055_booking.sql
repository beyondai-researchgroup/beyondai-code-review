-- 055_booking.sql
-- Self-booking of time slots: the protocol step type SLOT_BOOKING, the researcher's slots, the
-- participants' reservations and the shared link of a booking step (2026-11-24).
--
-- Purely additive and idempotent. Nothing in an existing research changes: no existing step has this type.
--
--   * ResearchProtocolStep may now have StepType 'SLOT_BOOKING'
--     (Config: {"distribution":"PERSONAL"|"SHARED","allowCancel":bool,"cancelDeadlineHours":int}).
--   * BookingSlot      one bookable time slot of a booking step. Capacity 1 = individual, >1 = group.
--                      BookedCount is kept in step with the reservations by the statements that book and
--                      cancel (see booking-andrejkatin/server.mjs), which is what makes the capacity safe
--                      under concurrent requests.
--   * BookingReservation one participant in one slot. At most one active reservation per participant and step.
--   * BookingStepLink  the shared (same for everybody) link token of a booking step.
--   * Participant.SelfEnrolledAt  set when the booking app created the participant (a shared-link booking by an unknown e-mail).
--                      Only such a participant is started in the protocol by their booking; imported participants wait for the researcher.
-- Slot date and time are local time in Europe/Belgrade, like every other appointment in the platform.

ALTER TABLE "ResearchProtocolStep" DROP CONSTRAINT IF EXISTS "ResearchProtocolStep_StepType_check";
ALTER TABLE "ResearchProtocolStep" ADD CONSTRAINT "ResearchProtocolStep_StepType_check"
  CHECK ("StepType" IN ('CONSENT', 'DEMOGRAPHIC', 'QUESTIONNAIRE', 'REI40', 'BIGFIVE', 'NASA_TLX',
                        'EXTERNAL_LINK', 'MESSAGE', 'MANUAL', 'EXPERIMENT', 'SLOT_BOOKING'));

CREATE TABLE IF NOT EXISTS "BookingSlot" (
  "Id"                    SERIAL PRIMARY KEY,
  "ResearchId"            INTEGER NOT NULL REFERENCES "Research"("Id") ON DELETE CASCADE,
  "StepId"                INTEGER NOT NULL REFERENCES "ResearchProtocolStep"("Id") ON DELETE CASCADE,
  "SlotDate"              DATE NOT NULL,
  "StartTime"             TIME NOT NULL,
  "DurationMinutes"       INTEGER NOT NULL DEFAULT 60,
  "Capacity"              INTEGER NOT NULL DEFAULT 1,
  "BookedCount"           INTEGER NOT NULL DEFAULT 0,
  "Kind"                  VARCHAR(12) NOT NULL DEFAULT 'IN_PERSON',
  "MeetingUrl"            VARCHAR(500),
  "Location"              VARCHAR(300),
  -- Optional filters: when set, only participants of that group / with that task see the slot.
  "GroupId"               INTEGER REFERENCES "ResearchGroup"("Id") ON DELETE RESTRICT,
  "ResearchTaskId"        INTEGER REFERENCES "ResearchTask"("Id") ON DELETE RESTRICT,
  "Active"                BOOLEAN NOT NULL DEFAULT TRUE,
  "CreatedByResearcherId" INTEGER REFERENCES "Researcher"("Id") ON DELETE SET NULL,
  "CreatedAt"             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "BookingSlot_Duration_check" CHECK ("DurationMinutes" BETWEEN 5 AND 480),
  CONSTRAINT "BookingSlot_Capacity_check" CHECK ("Capacity" BETWEEN 1 AND 500),
  CONSTRAINT "BookingSlot_BookedCount_check" CHECK ("BookedCount" >= 0),
  CONSTRAINT "BookingSlot_Kind_check" CHECK ("Kind" IN ('ONLINE', 'IN_PERSON'))
);
CREATE INDEX IF NOT EXISTS "IX_BookingSlot_Step" ON "BookingSlot" ("StepId", "SlotDate", "StartTime");
CREATE INDEX IF NOT EXISTS "IX_BookingSlot_Research" ON "BookingSlot" ("ResearchId");

CREATE TABLE IF NOT EXISTS "BookingReservation" (
  "Id"              SERIAL PRIMARY KEY,
  "SlotId"          INTEGER NOT NULL REFERENCES "BookingSlot"("Id") ON DELETE CASCADE,
  "StepId"          INTEGER NOT NULL REFERENCES "ResearchProtocolStep"("Id") ON DELETE CASCADE,
  "ParticipantGuid" UUID NOT NULL REFERENCES "Participant"("Guid") ON DELETE CASCADE,
  "BookedAt"        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "CancelledAt"     TIMESTAMPTZ,
  -- 'PARTICIPANT' | 'RESEARCHER' | 'CHANGED' (the participant moved to another slot)
  "CancelledBy"     VARCHAR(20),
  -- Opaque token of the "manage my booking" link in the confirmation mail.
  "CancelToken"     VARCHAR(64) NOT NULL,
  CONSTRAINT "UX_BookingReservation_CancelToken" UNIQUE ("CancelToken")
);
CREATE INDEX IF NOT EXISTS "IX_BookingReservation_Slot" ON "BookingReservation" ("SlotId") WHERE "CancelledAt" IS NULL;
-- One active reservation per participant and booking step.
CREATE UNIQUE INDEX IF NOT EXISTS "UX_BookingReservation_Active"
  ON "BookingReservation" ("StepId", "ParticipantGuid") WHERE "CancelledAt" IS NULL;

CREATE TABLE IF NOT EXISTS "BookingStepLink" (
  "StepId"      INTEGER PRIMARY KEY REFERENCES "ResearchProtocolStep"("Id") ON DELETE CASCADE,
  "SharedToken" VARCHAR(64) NOT NULL,
  "CreatedAt"   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "UX_BookingStepLink_Token" UNIQUE ("SharedToken")
);

ALTER TABLE "Participant" ADD COLUMN IF NOT EXISTS "SelfEnrolledAt" TIMESTAMPTZ;
