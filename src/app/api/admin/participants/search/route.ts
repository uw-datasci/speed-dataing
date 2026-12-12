import { RaftResponse } from "@uw-datasci/raft";
import { query } from "@/lib/db";
import { withAuth } from "@/lib/auth/api";
import { likePattern } from "@/lib/sql";

/** Typeahead results must reflect the latest submissions — never cache. */
export const dynamic = "force-dynamic";

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 20;

/**
 * Admin-only participant search for the manual pairing picker. Matches name,
 * email or WatIAM, and selects just the four fields the picker shows.
 */
export const GET = withAuth(
  async (request) => {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") ?? "").trim();
    const requested = Number.parseInt(searchParams.get("limit") ?? "", 10);
    const limit = Number.isFinite(requested)
      ? Math.min(Math.max(requested, 1), MAX_LIMIT)
      : DEFAULT_LIMIT;

    if (!q) {
      return RaftResponse.ok({ success: true, participants: [] });
    }

    const participants = await query<{
      id: string;
      name: string;
      email: string;
      pronouns: string | null;
    }>(
      `SELECT id, name, email, pronouns
         FROM form_responses
        WHERE NOT is_placeholder
          AND (name ILIKE $1 OR email ILIKE $1 OR wat_iam ILIKE $1)
        ORDER BY name
        LIMIT $2`,
      [likePattern(q), limit]
    );

    return RaftResponse.ok(
      { success: true, participants },
      { headers: { "Cache-Control": "no-store" } }
    );
  },
  { admin: true }
);
