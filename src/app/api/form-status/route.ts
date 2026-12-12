import { RaftClient, RaftResponse, withRaft } from "@uw-datasci/raft";
import { getSessionState, type SessionState } from "@/lib/settings";

const MESSAGES: Record<SessionState, string> = {
  idle: "Form is currently unavailable",
  form_active: "Form is active",
  matching_in_progress: "Form is locked - matching algorithm is running",
  matches_released: "Form is locked - matches have been released",
};

export const GET = withRaft(async () => {
  let sessionState: SessionState;
  try {
    sessionState = await getSessionState();
  } catch (error) {
    // Default to inactive so the form stays closed, but keep a record of the failure.
    await RaftClient.getInstance().reportError(
      new Error("Failed to fetch session state"),
      {
        route: "/api/form-status",
        details: error instanceof Error ? error.message : String(error),
      },
      "warning"
    );
    return RaftResponse.ok({
      isActive: false,
      error: "Failed to fetch session state",
      message: MESSAGES.idle,
      sessionState: "idle",
    });
  }

  return RaftResponse.ok({
    isActive: sessionState === "form_active",
    sessionState,
    message: MESSAGES[sessionState],
  });
});
