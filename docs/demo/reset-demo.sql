-- Resets the demo participant to the very beginning (local DB only), keeping the research and its protocol as configured.
--   docker exec -i beyondai-protocol-pg psql -U postgres -d beyondai_dev -v ON_ERROR_STOP=1 -v rid=343 -v pid=demo01 < reset-demo.sql
-- Everything the participant produced is deleted (consent, tokens, links, bookings, results, sessions, baseline, decisions, chat, logs, mail queue);
-- the participant row stays (e-mail, language, group) with consent and intro-mail marks cleared. Booking slots are freed and, for the demo,
-- placed in the laboratory.
BEGIN;
SET LOCAL session_replication_role = replica; -- the participant's rows are removed together, so foreign-key order does not matter
SELECT set_config('demo.rid', :'rid', true), set_config('demo.pid', :'pid', true);

DO $$
DECLARE r RECORD; g uuid; n int;
BEGIN
  SELECT "Guid" INTO g FROM "Participant" WHERE "ResearchId" = current_setting('demo.rid')::int AND "ParticipantId" = current_setting('demo.pid');
  IF g IS NULL THEN RAISE EXCEPTION 'participant not found'; END IF;
  FOR r IN
    SELECT c.table_name FROM information_schema.columns c
    JOIN information_schema.tables t ON t.table_name = c.table_name AND t.table_schema = c.table_schema AND t.table_type = 'BASE TABLE'
    WHERE c.table_schema = 'public' AND c.column_name = 'ParticipantGuid' AND c.table_name <> 'Participant' ORDER BY 1
  LOOP
    EXECUTE format('DELETE FROM %I WHERE "ParticipantGuid" = $1', r.table_name) USING g;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE NOTICE 'deleted % rows from %', n, r.table_name; END IF;
  END LOOP;
  UPDATE "Participant" SET "ConsentGivenAt" = NULL, "IntroEmailSentAt" = NULL WHERE "Guid" = g;
END $$;

UPDATE "BookingSlot" s SET "BookedCount" = COALESCE((SELECT COUNT(*) FROM "BookingReservation" b WHERE b."SlotId" = s."Id" AND b."CancelledAt" IS NULL), 0)
  WHERE s."ResearchId" = :rid;
COMMIT;
