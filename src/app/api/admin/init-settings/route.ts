import { RaftResponse } from "@uw-datasci/raft";
import { supabase } from "@/lib/supabase";
import { withAuth } from "@/lib/auth/api";
import { dbFailure } from "@/lib/api/db-failure";

const ROUTE = "/api/admin/init-settings";

export const POST = withAuth(
  async () => {
    console.log("[Init Settings API] Initializing settings table...");

    // First, try to create the settings table if it doesn't exist
    const { error: createTableError } = await supabase.rpc("create_settings_table_if_not_exists");

    if (createTableError) {
      console.log("[Init Settings API] Table creation RPC not available, trying direct insert...");
    }

    // Check if session_state setting already exists
    const { data: existingSetting, error: checkError } = await supabase
      .from("settings")
      .select("*")
      .eq("key", "session_state")
      .single();

    if (checkError && checkError.code !== "PGRST116") {
      return dbFailure("Failed to check existing settings", checkError, ROUTE);
    }

    if (existingSetting) {
      console.log("[Init Settings API] Session state setting already exists:", existingSetting);
      return RaftResponse.ok({
        success: true,
        message: "Settings already initialized",
        currentState: existingSetting.value,
      });
    }

    // Insert default session state
    const { data: insertData, error: insertError } = await supabase
      .from("settings")
      .insert({ key: "session_state", value: "idle" })
      .select();

    if (insertError) return dbFailure("Failed to initialize settings", insertError, ROUTE);

    console.log("[Init Settings API] Settings initialized successfully:", insertData);

    return RaftResponse.ok({
      success: true,
      message: "Settings initialized successfully",
      setting: insertData?.[0],
    });
  },
  { admin: true },
);
