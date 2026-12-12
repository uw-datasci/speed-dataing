import { RaftResponse } from "@uw-datasci/raft";
import { queryOne, withTransaction } from "@/lib/db";
import { withAuth } from "@/lib/auth/api";
import { getSetting } from "@/lib/settings";
import { applyRoundAction, isRoundAction } from "@/lib/round";

export const GET = withAuth(
  async () => {
    const setting = await getSetting("session_state");
    if (!setting) {
      return RaftResponse.serverError(
        new Error("Session state is missing"),
        "Session state is missing"
      );
    }

    // Shown in the reset and wipe confirmations before anything is deleted.
    const counts = await queryOne<{ total: number; not_retained: number }>(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE NOT stay_in_database)::int AS not_retained
         FROM form_responses
        WHERE NOT is_placeholder`
    );

    return RaftResponse.ok({
      success: true,
      setting,
      responsesToDelete:
        setting.value === "matches_released" ? (counts?.not_retained ?? 0) : null,
      totalResponses: counts?.total ?? 0,
    });
  },
  { admin: true }
);

export const PUT = withAuth(
  async (request) => {
    let body: { action?: unknown; confirmDelete?: unknown; confirmText?: unknown };
    try {
      body = await request.json();
    } catch {
      return RaftResponse.badRequest(undefined, "Action is required");
    }

    if (!body.action) return RaftResponse.badRequest(undefined, "Action is required");
    if (!isRoundAction(body.action))
      return RaftResponse.badRequest(undefined, "Invalid action");
    const action = body.action;

    const result = await withTransaction((tx) =>
      applyRoundAction(tx, action, {
        confirmDelete: body.confirmDelete === true,
        confirmText: typeof body.confirmText === "string" ? body.confirmText : undefined,
      })
    );

    if (!result.ok) return RaftResponse.json(result.body, result.status);

    console.log(
      `[Admin Settings API] ${action}: ${result.previousState} -> ${result.newState}`,
      result.summary
    );

    return RaftResponse.ok({
      success: true,
      setting: result.setting,
      action,
      newState: result.newState,
      ...result.summary,
    });
  },
  { admin: true }
);
