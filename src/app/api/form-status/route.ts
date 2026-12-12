import { RaftClient, RaftResponse, withRaft } from "@uw-datasci/raft";
import { supabase } from "@/lib/supabase";

export const GET = withRaft(async () => {
  console.log("[Form Status API] Checking form status...");

  const { data, error } = await supabase
    .from("settings")
    .select("*")
    .eq("key", "session_state")
    .single();

  if (error) {
    // Default to inactive so the form stays closed, but keep a record of the failure.
    await RaftClient.getInstance().reportError(
      new Error("Failed to fetch session state"),
      { route: "/api/form-status", code: error.code, details: error.message },
      "warning",
    );
    return RaftResponse.ok({
      isActive: false,
      error: "Failed to fetch session state",
      message: "Form is currently unavailable",
      sessionState: "idle",
    });
  }

  const sessionState = data?.value || "idle";
  const isActive = sessionState === "form_active";

  console.log("[Form Status API] Session state:", { sessionState, isActive });

  let message = "Form is currently unavailable";
  if (sessionState === "form_active") {
    message = "Form is active";
  } else if (sessionState === "matching_in_progress") {
    message = "Form is locked - matching algorithm is running";
  } else if (sessionState === "matches_released") {
    message = "Form is locked - matches have been released";
  }

  return RaftResponse.ok({ isActive, sessionState, message });
});
