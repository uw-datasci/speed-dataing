import { RaftResponse } from "@uw-datasci/raft";
import { supabase } from "@/lib/supabase";
import { withAuth } from "@/lib/auth/api";
import { dbFailure } from "@/lib/api/db-failure";

const ROUTE = "/api/user/next-round-opt-in";

const NO_EMAIL = () =>
  RaftResponse.badRequest(undefined, "Your account does not have an email address");

/** Returns an error response unless matches have been released, else null. */
async function ensureMatchesReleased(): Promise<Response | null> {
  const { data, error } = await supabase
    .from("settings")
    .select("value")
    .eq("key", "session_state")
    .single();

  if (error) return dbFailure("Failed to check round state", error, ROUTE);

  if (data.value !== "matches_released") {
    return RaftResponse.json(
      { error: "Next-round opt-in is only available after matches are released" },
      409
    );
  }

  return null;
}

export const GET = withAuth(async (_request, _context, user) => {
  if (!user.email) return NO_EMAIL();

  const stateError = await ensureMatchesReleased();
  if (stateError) return stateError;

  const { data, error } = await supabase
    .from("form_responses")
    .select("stay_in_database")
    .eq("email", user.email)
    .single();

  if (error?.code === "PGRST116") {
    return RaftResponse.ok({ hasResponse: false, optedIn: false });
  }
  if (error) return dbFailure("Failed to fetch opt-in status", error, ROUTE);

  return RaftResponse.ok({
    hasResponse: true,
    optedIn: data.stay_in_database,
  });
});

export const POST = withAuth(async (request, _context, user) => {
  if (!user.email) return NO_EMAIL();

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

  const { data, error } = await supabase
    .from("form_responses")
    .update({ stay_in_database: optedIn })
    .eq("email", user.email)
    .select("id")
    .single();

  if (error && error.code !== "PGRST116") {
    return dbFailure("Failed to save next-round preference", error, ROUTE);
  }
  if (!data) {
    return RaftResponse.notFound("Submit a response before opting in");
  }

  return RaftResponse.ok({ success: true, optedIn });
});
