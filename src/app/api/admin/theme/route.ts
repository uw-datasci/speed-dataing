import { RaftResponse } from "@uw-datasci/raft";
import { withAuth } from "@/lib/auth/api";
import { setSetting } from "@/lib/settings";

/** Admin-only — sets the site theme for all users. */
export const PUT = withAuth(
  async (request) => {
    const { theme } = await request.json();
    if (theme !== "default" && theme !== "valentines") {
      return RaftResponse.badRequest(undefined, "Invalid theme");
    }

    await setSetting("theme", theme);
    return RaftResponse.ok({ success: true, theme });
  },
  { admin: true },
);
