// Helpers for the dry run: an authenticated admin call, the mails the fake relay caught, and DB queries through docker psql.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const ADMIN_REPO = 'C:/Users/Andrej/Documents/admin-dashboard-andrejkatin';
const env = Object.fromEntries(fs.readFileSync(`${ADMIN_REPO}/.env.local`, 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const jwt = createRequire(`${ADMIN_REPO}/package.json`)('jsonwebtoken');
export const token = jwt.sign({ sub: 1, email: 'katin.andrej96@gmail.com', firstName: 'Andrej', lastName: 'Katin', isSuperAdmin: true, researchIds: [], researchRoles: {} }, env.JWT_SECRET, { expiresIn: '6h' });
export const engineSecret = env.PROTOCOL_ENGINE_SECRET;

export async function admin(method, url, body) {
  const res = await fetch((process.env.ADMIN_API ?? 'http://localhost:4312') + '/api/admin' + url, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
}

export async function mails() {
  return (await (await fetch('http://localhost:4399/messages')).json());
}

export function psql(sqlText) {
  return execFileSync('docker', ['exec', '-i', 'beyondai-protocol-pg', 'psql', '-U', 'postgres', '-d', process.env.PSQL_DB ?? 'beyondai_dev', '-At', '-F', '|', '-c', sqlText], { encoding: 'utf8' }).trim();
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** href values of the buttons in a mail body */
export function linksOf(html) {
  return [...html.matchAll(/href="([^"]+)"[^>]*>([^<]*)</g)].map((m) => ({ url: m[1].replace(/&amp;/g, '&'), label: m[2].trim() }));
}

/** Deletes a throwaway participant with everything that references it (every table with a ParticipantGuid column). */
export function purgeParticipant(researchId, participantId) {
  psql(`DO $$ DECLARE r RECORD; g uuid; BEGIN
    SELECT "Guid" INTO g FROM "Participant" WHERE "ResearchId" = ${researchId} AND "ParticipantId" = '${participantId}';
    IF g IS NULL THEN RETURN; END IF;
    SET LOCAL session_replication_role = replica;
    FOR r IN SELECT c.table_name FROM information_schema.columns c JOIN information_schema.tables t ON t.table_name = c.table_name AND t.table_schema = c.table_schema AND t.table_type = 'BASE TABLE'
      WHERE c.table_schema = 'public' AND c.column_name = 'ParticipantGuid' AND c.table_name <> 'Participant' LOOP
      EXECUTE format('DELETE FROM %I WHERE "ParticipantGuid" = $1', r.table_name) USING g;
    END LOOP;
    DELETE FROM "Participant" WHERE "Guid" = g;
    UPDATE "BookingSlot" s SET "BookedCount" = COALESCE((SELECT COUNT(*) FROM "BookingReservation" b WHERE b."SlotId" = s."Id" AND b."CancelledAt" IS NULL), 0);
  END $$;`);
}
