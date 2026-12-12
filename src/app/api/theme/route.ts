import { RaftClient, RaftResponse, withRaft } from "@uw-datasci/raft";
import { supabase } from "@/lib/supabase";

/** Public — returns the current site theme so all users see the same one. */
export const GET = withRaft(async () => {
  const { data, error } = await supabase
    .from("settings")
    .select("value")
    .eq("key", "theme")
    .single();

  if (error && error.code !== "PGRST116") {
    // Degrade to the default theme, but keep a record of the failure.
    await RaftClient.getInstance().reportError(
      new Error("Failed to fetch site theme"),
      { route: "/api/theme", code: error.code, details: error.message },
      "warning",
    );
  }

  // Row doesn't exist yet (or the read failed) — fall back to default.
  return RaftResponse.ok({ theme: data?.value ?? "default" });
});
