import { RaftResponse } from "@uw-datasci/raft";
import { queryOne } from "@/lib/db";
import { withAuth } from "@/lib/auth/api";
import { MEN_PRONOUN_PATTERN, WOMEN_PRONOUN_PATTERN } from "@/lib/gender";

/** Polled every few seconds by /admin/live-ratio — never cache it. */
export const dynamic = "force-dynamic";

/** Admin-only — live count of submitted profiles by gender (placeholder excluded). */
export const GET = withAuth(
  async () => {
    const counts = await queryOne<{ men: number; women: number }>(
      `SELECT count(*) FILTER (WHERE pronouns ILIKE $1)::int AS men,
              count(*) FILTER (WHERE pronouns ILIKE $2)::int AS women
         FROM form_responses
        WHERE NOT is_placeholder`,
      [MEN_PRONOUN_PATTERN, WOMEN_PRONOUN_PATTERN],
    );

    return RaftResponse.ok(
      {
        men: counts?.men ?? 0,
        women: counts?.women ?? 0,
        lastUpdated: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
  { admin: true },
);
