import { RaftResponse } from "@uw-datasci/raft";
import { supabase } from "@/lib/supabase";
import { withAuth } from "@/lib/auth/api";
import { dbFailure } from "@/lib/api/db-failure";

/** Admin-only — sets the site theme for all users. */
export const PUT = withAuth(
  async (request) => {
    const { theme } = await request.json();
    if (theme !== "default" && theme !== "valentines") {
      return RaftResponse.badRequest(undefined, "Invalid theme");
    }

    const { error } = await supabase
      .from("settings")
      .upsert({ key: "theme", value: theme }, { onConflict: "key" });

    if (error) return dbFailure("Failed to update theme", error, "/api/admin/theme");

    return RaftResponse.ok({ success: true, theme });
  },
  { admin: true },
);
