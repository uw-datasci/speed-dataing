import { RaftResponse } from "@uw-datasci/raft";
import { query, queryOne } from "@/lib/db";
import { withAuth } from "@/lib/auth/api";

interface Totals {
  total_responses: number;
  unique_users: number;
  weekly_responses: number;
}

/** Admin dashboard counters. The odd-count placeholder is never counted. */
export const GET = withAuth(
  async () => {
    const [totals, daily, recentResponses] = await Promise.all([
      queryOne<Totals>(
        `SELECT count(*)::int AS total_responses,
              count(DISTINCT user_id)::int AS unique_users,
              count(*) FILTER (WHERE created_at >= now() - interval '7 days')::int AS weekly_responses
         FROM form_responses
        WHERE NOT is_placeholder`
      ),
      // One row per UTC day for the last 7 days, including days with no responses.
      query<{ date: string; count: number }>(
        `SELECT to_char(d.day, 'YYYY-MM-DD') AS date, count(r.id)::int AS count
         FROM generate_series(
                (now() AT TIME ZONE 'UTC')::date - 6,
                (now() AT TIME ZONE 'UTC')::date,
                interval '1 day'
              ) AS d(day)
         LEFT JOIN form_responses r
           ON NOT r.is_placeholder
          AND (r.created_at AT TIME ZONE 'UTC')::date = d.day::date
        GROUP BY d.day
        ORDER BY d.day`
      ),
      query(
        `SELECT id, name, email, program, year, created_at
         FROM form_responses
        WHERE NOT is_placeholder
        ORDER BY created_at DESC
        LIMIT 10`
      ),
    ]);

    return RaftResponse.ok({
      totalResponses: totals?.total_responses ?? 0,
      uniqueUsers: totals?.unique_users ?? 0,
      weeklyResponses: totals?.weekly_responses ?? 0,
      dailyStats: daily,
      recentResponses,
      lastUpdated: new Date().toISOString(),
      tableUsed: "form_responses",
    });
  },
  { admin: true }
);
