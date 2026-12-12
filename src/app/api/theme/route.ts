import { RaftClient, RaftResponse, withRaft } from "@uw-datasci/raft";
import { getSetting } from "@/lib/settings";

/** Public — returns the current site theme so all users see the same one. */
export const GET = withRaft(async () => {
  try {
    const row = await getSetting("theme");
    return RaftResponse.ok({ theme: row?.value ?? "default" });
  } catch (error) {
    // Degrade to the default theme, but keep a record of the failure.
    await RaftClient.getInstance().reportError(
      new Error("Failed to fetch site theme"),
      { route: "/api/theme", details: error instanceof Error ? error.message : String(error) },
      "warning",
    );
    return RaftResponse.ok({ theme: "default" });
  }
});
