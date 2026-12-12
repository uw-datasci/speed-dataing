import "server-only";

import type { Queryable } from "./db";
import { lockSessionState, setSetting, type SessionState, type SettingRow } from "./settings";

/**
 * The round lifecycle, enforced on the server:
 *
 *   idle ─start_form→ form_active ─start_matching→ matching_in_progress ─release_matches→ matches_released
 *     ↑______________________________ reset / wipe (from any state) ______________________________|
 *
 * Every action runs inside one transaction holding the session_state row lock,
 * so a round's data changes all land together or not at all.
 */
export type RoundAction =
  "start_form" | "start_matching" | "release_matches" | "reset" | "wipe";

export const ROUND_ACTIONS: readonly RoundAction[] = [
  "start_form",
  "start_matching",
  "release_matches",
  "reset",
  "wipe",
];

/** Forward steps: the only state each may start from, and where it leads. */
export const FORWARD_TRANSITIONS = {
  start_form: { from: "idle", to: "form_active" },
  start_matching: { from: "form_active", to: "matching_in_progress" },
  release_matches: { from: "matching_in_progress", to: "matches_released" },
} as const satisfies Record<string, { from: SessionState; to: SessionState }>;

/** Typed by the admin to confirm a full wipe. */
export const WIPE_CONFIRMATION = "WIPE";

export interface RoundActionOptions {
  /** Required to reset after release, which deletes responses that did not opt in. */
  confirmDelete?: boolean;
  /** Must equal WIPE_CONFIRMATION for a wipe. */
  confirmText?: string;
}

export interface RoundSummary {
  /** Responses deleted (never counts the placeholder). */
  deletedResponses?: number;
  /** Released pairs newly added to previous_matches. */
  archivedMatches?: number;
}

export type RoundActionResult =
  | {
      ok: true;
      previousState: SessionState;
      newState: SessionState;
      setting: SettingRow;
      summary: RoundSummary;
    }
  | { ok: false; status: 400 | 409; body: Record<string, unknown> };

export function isRoundAction(value: unknown): value is RoundAction {
  return typeof value === "string" && (ROUND_ACTIONS as readonly string[]).includes(value);
}

async function count(tx: Queryable, text: string): Promise<number> {
  const rows = await tx.query<{ n: number }>(text);
  return rows[0]?.n ?? 0;
}

/** Clears everything that only lives for one round: draft/current matches, manual pairs, the placeholder. */
async function clearRoundState(tx: Queryable) {
  await tx.query("DELETE FROM curr_matches");
  await tx.query("DELETE FROM manual_match_pairs");
  await tx.query("DELETE FROM form_responses WHERE is_placeholder");
}

/** Run one admin action. Call inside `withTransaction`. */
export async function applyRoundAction(
  tx: Queryable,
  action: RoundAction,
  options: RoundActionOptions = {}
): Promise<RoundActionResult> {
  const previousState = await lockSessionState(tx);
  const summary: RoundSummary = {};
  let newState: SessionState;

  switch (action) {
    case "start_form":
    case "start_matching":
    case "release_matches": {
      const { from, to } = FORWARD_TRANSITIONS[action];
      if (previousState !== from) {
        return {
          ok: false,
          status: 409,
          body: {
            error: `Can't ${action.replace("_", " ")} from ${previousState}`,
            currentState: previousState,
          },
        };
      }

      if (action === "release_matches") {
        if ((await count(tx, "SELECT count(*)::int AS n FROM curr_matches")) === 0) {
          return {
            ok: false,
            status: 409,
            body: {
              error: "Run matching before releasing matches",
              currentState: previousState,
            },
          };
        }
        // Archive on release (not on every matching run), keyed by SSO user id so
        // pairs never repeat in later rounds. Placeholder pairs have no user id.
        const archived = await tx.query<{ id: string }>(
          `INSERT INTO previous_matches (person1_user_id, person2_user_id, similarity_score, emoji)
           SELECT a.user_id, b.user_id, m.similarity_score, m.emoji
             FROM curr_matches m
             JOIN form_responses a ON a.id = m.person1_id
             JOIN form_responses b ON b.id = m.person2_id
            WHERE a.user_id IS NOT NULL AND b.user_id IS NOT NULL
           ON CONFLICT DO NOTHING
           RETURNING id`
        );
        summary.archivedMatches = archived.length;
      }

      newState = to;
      break;
    }

    case "reset": {
      if (previousState === "matches_released") {
        if (options.confirmDelete !== true) {
          return {
            ok: false,
            status: 409,
            body: {
              error:
                "Resetting now deletes responses that did not opt in. Confirm the reset to continue.",
              requiresConfirmation: true,
            },
          };
        }
        // Only people who opted in carry over; their opt-in is cleared for the next round.
        summary.deletedResponses = await count(
          tx,
          `WITH gone AS (
             DELETE FROM form_responses WHERE NOT stay_in_database AND NOT is_placeholder RETURNING 1
           ) SELECT count(*)::int AS n FROM gone`
        );
        await tx.query(
          "UPDATE form_responses SET stay_in_database = false WHERE stay_in_database"
        );
      }
      await clearRoundState(tx);
      newState = "idle";
      break;
    }

    case "wipe": {
      if (options.confirmText !== WIPE_CONFIRMATION) {
        return {
          ok: false,
          status: 400,
          body: { error: `Type ${WIPE_CONFIRMATION} to confirm deleting every response` },
        };
      }
      await clearRoundState(tx);
      // Released history in previous_matches is kept, so past pairs never repeat.
      summary.deletedResponses = await count(
        tx,
        "WITH gone AS (DELETE FROM form_responses RETURNING 1) SELECT count(*)::int AS n FROM gone"
      );
      newState = "idle";
      break;
    }
  }

  const setting = await setSetting("session_state", newState, tx);
  return { ok: true, previousState, newState, setting, summary };
}
