import { RaftResponse } from "@uw-datasci/raft";
import { queryOne } from "@/lib/db";
import { withAuth } from "@/lib/auth/api";
import { getSessionState } from "@/lib/settings";

/** Returns an error response unless matches have been released, else null. */
async function ensureMatchesReleased(): Promise<Response | null> {
  if ((await getSessionState()) !== "matches_released") {
    return RaftResponse.json(
      { error: "Next-round opt-in is only available after matches are released" },
      409,
    );
  }
  return null;
}

export const GET = withAuth(async (_request, _context, user) => {
  const stateError = await ensureMatchesReleased();
  if (stateError) return stateError;

  const row = await queryOne<{ stay_in_database: boolean }>(
    "SELECT stay_in_database FROM form_responses WHERE user_id = $1",
    [user.id],
  );

  if (!row) return RaftResponse.ok({ hasResponse: false, optedIn: false });
  return RaftResponse.ok({ hasResponse: true, optedIn: row.stay_in_database });
});

export const POST = withAuth(async (request, _context, user) => {
  const stateError = await ensureMatchesReleased();
  if (stateError) return stateError;

  let optedIn: unknown;
  try {
    ({ optedIn } = await request.json());
  } catch {
    return RaftResponse.badRequest(undefined, "A boolean optedIn value is required");
  }
  if (typeof optedIn !== "boolean") {
    return RaftResponse.badRequest(undefined, "A boolean optedIn value is required");
  }

  const updated = await queryOne<{ id: string }>(
    "UPDATE form_responses SET stay_in_database = $2 WHERE user_id = $1 RETURNING id",
    [user.id, optedIn],
  );
  if (!updated) return RaftResponse.notFound("Submit a response before opting in");

  return RaftResponse.ok({ success: true, optedIn });
});
