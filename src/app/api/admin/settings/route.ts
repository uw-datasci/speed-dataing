import { RaftResponse } from "@uw-datasci/raft";
import { supabase } from "@/lib/supabase";
import { withAuth } from "@/lib/auth/api";
import { dbFailure } from "@/lib/api/db-failure";

const ROUTE = "/api/admin/settings";

export const GET = withAuth(
  async () => {
    console.log("[Admin Settings API] Fetching session state...");

    const { data, error } = await supabase
      .from("settings")
      .select("*")
      .eq("key", "session_state")
      .single();

    if (error) return dbFailure("Failed to fetch session state", error, ROUTE);

    console.log("[Admin Settings API] Session state fetched:", data);

    // Resetting from matches_released deletes these, so the admin page shows the count before confirming.
    let responsesToDelete: number | null = null;
    if (data?.value === "matches_released") {
      const { count, error: countError } = await supabase
        .from("form_responses")
        .select("id", { count: "exact", head: true })
        .eq("stay_in_database", false);

      if (countError) {
        console.error("[Admin Settings API] Error counting responses not retained for future rounds:", countError);
      } else {
        responsesToDelete = count ?? 0;
      }
    }

    return RaftResponse.ok({ success: true, setting: data, responsesToDelete });
  },
  { admin: true },
);

export const PUT = withAuth(
  async (request) => {
    const { action, confirmDelete } = await request.json();

    console.log("[Admin Settings API] Processing action:", action);

    if (!action) {
      return RaftResponse.badRequest(undefined, "Action is required");
    }

    let newState: string;

    // Define the state transitions
    switch (action) {
      case "start_form":
        newState = "form_active";
        break;
      case "start_matching":
        // Only lock the form / set state here. Matching runs via
        // POST /api/admin/run-matching (see admin "Run Matching Algorithm").
        // Spawning `node src/lib/matchmaker/match.ts` fails on Vercel — .ts
        // sources are not in the serverless bundle.
        newState = "matching_in_progress";
        break;
      case "release_matches":
        newState = "matches_released";
        break;
      case "reset":
        newState = "idle";
        break;
      default:
        return RaftResponse.badRequest(undefined, "Invalid action");
    }

    if (action === "reset") {
      const { data: currentSetting, error: currentSettingError } = await supabase
        .from("settings")
        .select("value")
        .eq("key", "session_state")
        .single();

      if (currentSettingError) {
        return dbFailure("Failed to check round state", currentSettingError, ROUTE);
      }

      if (currentSetting.value === "matches_released") {
        if (confirmDelete !== true) {
          return RaftResponse.json(
            {
              error: "Resetting now deletes responses that did not opt in. Confirm the reset to continue.",
              requiresConfirmation: true,
            },
            409
          );
        }

        const { error: cleanupError, count } = await supabase
          .from("form_responses")
          .delete({ count: "exact" })
          .eq("stay_in_database", false);

        if (cleanupError) {
          return dbFailure("Failed to remove responses not retained for future rounds", cleanupError, ROUTE);
        }

        console.log("[Admin Settings API] Removed responses not retained for future rounds:", count);

        const { error: preferenceResetError } = await supabase
          .from("form_responses")
          .update({ stay_in_database: false })
          .eq("stay_in_database", true);

        if (preferenceResetError) {
          return dbFailure("Failed to reset next-round opt-ins", preferenceResetError, ROUTE);
        }
      }

      // Manual pairs only apply to one round, so a reset clears them.
      const { error: clearPairsError, count: clearedPairs } = await supabase
        .from("manual_match_pairs")
        .delete({ count: "exact" })
        .not("id", "is", null);

      if (clearPairsError) return dbFailure("Failed to clear manual pairs", clearPairsError, ROUTE);

      console.log("[Admin Settings API] Cleared manual pairs:", clearedPairs);
    }

    // Update the session state
    const { data, error } = await supabase
      .from("settings")
      .upsert({ key: "session_state", value: newState }, { onConflict: "key" })
      .select();

    if (error) return dbFailure("Failed to update session state", error, ROUTE);

    console.log("[Admin Settings API] Session state updated successfully:", data);

    return RaftResponse.ok({
      success: true,
      setting: data?.[0],
      action,
      newState,
    });
  },
  { admin: true },
);
