import { RaftResponse } from "@uw-datasci/raft";
import { queryOne } from "@/lib/db";
import { withAuth } from "@/lib/auth/api";

export const GET = withAuth(async (_request, _context, user) => {
  const submission = await queryOne<{ id: string; name: string }>(
    "SELECT id, name FROM form_responses WHERE user_id = $1",
    [user.id],
  );

  if (!submission) {
    return RaftResponse.ok({ hasSubmitted: false, message: "No existing submission found" });
  }

  return RaftResponse.ok({
    hasSubmitted: true,
    submission,
    message: "User has already submitted a response",
  });
});
