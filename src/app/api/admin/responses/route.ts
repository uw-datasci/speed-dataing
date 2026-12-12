import { RaftResponse } from "@uw-datasci/raft";
import { query } from "@/lib/db";
import { withAuth } from "@/lib/auth/api";
import { likePattern } from "@/lib/sql";

/** Columns the admin table can sort by, mapped to trusted SQL identifiers. */
const SORT_COLUMNS: Record<string, string> = {
  id: "id",
  name: "name",
  email: "email",
  program: "program",
  year: "year",
  created_at: "created_at",
};

/** Everything an admin sees about a response — never the embedding. */
const RESPONSE_COLUMNS = `id, user_id, email, wat_iam, name, pronouns, program, year, social_media_links,
  career, friend_traits, self_desc, goal, fun, music, class_seat, evil_hobby, most_likely_to,
  caught_watching, intention, stay_in_database, created_at`;

const MAX_LIMIT = 100;

/**
 * Paginated responses for the admin Responses tab. People already in a manual
 * pair and the odd-count placeholder are left out.
 */
export const GET = withAuth(
  async (request) => {
    const { searchParams } = new URL(request.url);
    const page = Math.max(Number.parseInt(searchParams.get("page") || "1", 10) || 1, 1);
    const limit = Math.min(
      Math.max(Number.parseInt(searchParams.get("limit") || "20", 10) || 20, 1),
      MAX_LIMIT
    );
    const search = (searchParams.get("search") || "").trim();
    const sortBy = SORT_COLUMNS[searchParams.get("sortBy") || ""]
      ? searchParams.get("sortBy")!
      : "created_at";
    const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";

    const params: unknown[] = [limit, (page - 1) * limit];
    let searchClause = "";
    if (search) {
      params.push(likePattern(search));
      searchClause = `AND (name ILIKE $3 OR email ILIKE $3 OR wat_iam ILIKE $3 OR program ILIKE $3
      OR year ILIKE $3 OR career ILIKE $3 OR pronouns ILIKE $3)`;
    }

    const rows = await query<Record<string, unknown> & { total_count: number }>(
      `SELECT ${RESPONSE_COLUMNS}, count(*) OVER ()::int AS total_count
       FROM form_responses r
      WHERE NOT is_placeholder
        AND NOT EXISTS (
          SELECT 1 FROM manual_match_pairs mp
           WHERE mp.person1_id = r.id OR mp.person2_id = r.id
        )
        ${searchClause}
      ORDER BY ${SORT_COLUMNS[sortBy]} ${sortOrder}, id
      LIMIT $1 OFFSET $2`,
      params
    );

    const totalCount = rows[0]?.total_count ?? 0;
    const totalPages = Math.ceil(totalCount / limit);
    const responses = rows.map(({ total_count: _total, ...row }) => row);

    return RaftResponse.ok({
      responses,
      pagination: {
        currentPage: page,
        totalPages,
        totalCount,
        limit,
        hasNext: page < totalPages,
        hasPrev: page > 1,
      },
      filters: { search, sortBy, sortOrder },
    });
  },
  { admin: true }
);
