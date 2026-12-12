import { RaftResponse } from "@uw-datasci/raft";
import { supabase } from "@/lib/supabase";
import { withAuth } from "@/lib/auth/api";
import { dbFailure } from "@/lib/api/db-failure";

export const GET = withAuth(async (_request, _context, user) => {
  const email = user.email;

  if (!email) {
    return RaftResponse.badRequest(undefined, "Your account has no email address");
  }

  console.log("[Form Submit Check API] Checking for existing submission:", email);

  // Check if user has already submitted
  const { data, error } = await supabase
    .from("form_responses")
    .select("id, name")
    .eq("email", email)
    .single();

  if (error) {
    if (error.code === "PGRST116") {
      // No record found
      console.log("[Form Submit Check API] No existing submission found");
      return RaftResponse.ok({
        hasSubmitted: false,
        message: "No existing submission found",
      });
    }
    return dbFailure("Failed to check submission status", error, "/api/form-submit/check");
  }

  console.log("[Form Submit Check API] Existing submission found:", data);
  return RaftResponse.ok({
    hasSubmitted: true,
    submission: data,
    message: "User has already submitted a response",
  });
});
