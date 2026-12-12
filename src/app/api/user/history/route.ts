import { RaftResponse } from "@uw-datasci/raft";
import { query } from "@/lib/db";
import { withAuth } from "@/lib/auth/api";

interface HistoryRow {
  id: string;
  similarity_score: number;
  emoji: string | null;
  name: string | null;
  social_media_links: string | null;
  program: string | null;
  year: string | null;
}

/**
 * The signed-in person's released matches across every round, keyed by SSO
 * user id (stable across rounds, unlike response ids). A partner whose response
 * has since been deleted still appears, without details.
 */
export const GET = withAuth(async (_request, _context, user) => {
  const rows = await query<HistoryRow>(
    `SELECT pm.id, pm.similarity_score, pm.emoji,
            p.name, p.social_media_links, p.program, p.year
       FROM previous_matches pm
       LEFT JOIN form_responses p
         ON p.user_id = CASE WHEN pm.person1_user_id = $1 THEN pm.person2_user_id ELSE pm.person1_user_id END
      WHERE pm.person1_user_id = $1 OR pm.person2_user_id = $1
      ORDER BY pm.created_at DESC`,
    [user.id],
  );

  if (rows.length === 0) {
    return RaftResponse.ok({ matches: [], message: "No previous matches found" });
  }

  const matches = rows.map((row) => ({
    matchedUserId: row.id,
    name: row.name || "Former participant",
    social_media_links: row.social_media_links || "",
    program: row.program || "Unknown",
    year: row.year || "Unknown",
    similarity_score: row.similarity_score ?? 0,
    emoji: row.emoji || "🤝",
  }));

  return RaftResponse.ok({ matches, message: "Previous matches retrieved successfully" });
});
