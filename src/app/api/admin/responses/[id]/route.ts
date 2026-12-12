import { RaftResponse } from "@uw-datasci/raft";
import { queryOne } from "@/lib/db";
import { withAuth } from "@/lib/auth/api";
import { isUuid } from "@/lib/sql";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Admin-only — removes one response (a test signup or a dropout). Their manual
 * pair and current match go with it (ON DELETE CASCADE); released match history
 * in previous_matches is kept, so they are never re-paired with a past partner.
 */
export const DELETE = withAuth<Ctx>(
  async (_request, { params }) => {
    const { id } = await params;
    if (!isUuid(id)) return RaftResponse.badRequest(undefined, "Response ID is required");

    const deleted = await queryOne<{ id: string; name: string }>(
      "DELETE FROM form_responses WHERE id = $1 AND NOT is_placeholder RETURNING id, name",
      [id],
    );
    if (!deleted) return RaftResponse.notFound("Response not found");

    return RaftResponse.ok({ success: true, deleted });
  },
  { admin: true },
);
