import "server-only";

import { query, type Queryable } from "./db";

export const SESSION_STATES = [
  "idle",
  "form_active",
  "matching_in_progress",
  "matches_released",
] as const;
export type SessionState = (typeof SESSION_STATES)[number];

export interface SettingRow {
  id: number;
  key: string;
  value: string;
  created_at: Date;
  updated_at: Date;
}

export async function getSetting(
  key: string,
  db: Queryable = { query }
): Promise<SettingRow | null> {
  const rows = await db.query<SettingRow>(
    "SELECT id, key, value, created_at, updated_at FROM settings WHERE key = $1",
    [key]
  );
  return rows[0] ?? null;
}

export async function setSetting(
  key: string,
  value: string,
  db: Queryable = { query }
): Promise<SettingRow> {
  const rows = await db.query<SettingRow>(
    `INSERT INTO settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
     RETURNING id, key, value, created_at, updated_at`,
    [key, value]
  );
  return rows[0];
}

function toSessionState(value: string | undefined): SessionState {
  return (SESSION_STATES as readonly string[]).includes(value ?? "")
    ? (value as SessionState)
    : "idle";
}

/** Current round state; a missing row counts as idle. */
export async function getSessionState(db?: Queryable): Promise<SessionState> {
  const row = await getSetting("session_state", db);
  return toSessionState(row?.value);
}

/** Read and lock the state row for the rest of a transaction, so concurrent admin actions serialize. */
export async function lockSessionState(tx: Queryable): Promise<SessionState> {
  const rows = await tx.query<{ value: string }>(
    "SELECT value FROM settings WHERE key = 'session_state' FOR UPDATE"
  );
  return toSessionState(rows[0]?.value);
}
