import { RaftResponse, withRaft } from "@uw-datasci/raft";
import { createAuthServerClient } from "@/lib/auth/supabase-server";

/**
 * Clears the shared uwdatascience.ca session cookie. Because the session
 * is shared across club apps, this also signs the user out of the main
 * site and any sibling apps.
 */
export const POST = withRaft(async () => {
  const supabase = await createAuthServerClient();
  await supabase.auth.signOut();
  return RaftResponse.ok({ success: true });
});
