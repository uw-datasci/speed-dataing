import { RaftResponse } from "@uw-datasci/raft";
import { isPgError, PG_UNIQUE_VIOLATION, query, queryOne } from "@/lib/db";
import { withAuth } from "@/lib/auth/api";
import { getSessionState } from "@/lib/settings";
import { isUuid } from "@/lib/sql";

/*
 * Admin manual pairing. The request and response shapes follow the contract
 * documented in src/lib/manual-pairs.ts, which the manual pairing UI calls.
 */

export const dynamic = "force-dynamic";

const ALREADY_PAIRED = "One or both people are already assigned to a manual pair";

type Participant = { id: string; name: string; email: string; pronouns: string | null };

interface PairRow {
  id: string;
  created_at: Date;
  p1_id: string;
  p1_name: string | null;
  p1_email: string | null;
  p1_pronouns: string | null;
  p2_id: string;
  p2_name: string | null;
  p2_email: string | null;
  p2_pronouns: string | null;
}

const PAIR_SELECT = `
  SELECT mp.id, mp.created_at,
         a.id AS p1_id, a.name AS p1_name, a.email AS p1_email, a.pronouns AS p1_pronouns,
         b.id AS p2_id, b.name AS p2_name, b.email AS p2_email, b.pronouns AS p2_pronouns
    FROM manual_match_pairs mp
    JOIN form_responses a ON a.id = mp.person1_id
    JOIN form_responses b ON b.id = mp.person2_id`;

function participant(
  id: string,
  name: string | null,
  email: string | null,
  pronouns: string | null
): Participant {
  return { id, name: name || "(no name)", email: email ?? "", pronouns: pronouns || null };
}

function toPair(row: PairRow) {
  return {
    id: row.id,
    created_at: row.created_at,
    person1: participant(row.p1_id, row.p1_name, row.p1_email, row.p1_pronouns),
    person2: participant(row.p2_id, row.p2_name, row.p2_email, row.p2_pronouns),
  };
}

/** Manual pairs can only change before matching starts, so the algorithm sees a fixed set. */
async function ensurePairingWindow(): Promise<Response | null> {
  const state = await getSessionState();
  if (state !== "idle" && state !== "form_active") {
    return RaftResponse.json(
      { error: "Manual pairs can only be changed before matching starts" },
      409
    );
  }
  return null;
}

export const GET = withAuth(
  async () => {
    const rows = await query<PairRow>(`${PAIR_SELECT} ORDER BY mp.created_at DESC`);
    return RaftResponse.ok(
      { success: true, pairs: rows.map(toPair) },
      { headers: { "Cache-Control": "no-store" } }
    );
  },
  { admin: true }
);

export const POST = withAuth(
  async (request) => {
    let body: { person1_id?: unknown; person2_id?: unknown };
    try {
      body = await request.json();
    } catch {
      return RaftResponse.badRequest(undefined, "Two participants are required");
    }

    if (!isUuid(body.person1_id) || !isUuid(body.person2_id)) {
      return RaftResponse.badRequest(undefined, "Two participants are required");
    }
    if (body.person1_id === body.person2_id) {
      return RaftResponse.badRequest(undefined, "Choose two different people");
    }

    const pairingWindowError = await ensurePairingWindow();
    if (pairingWindowError) return pairingWindowError;

    // Stored in a fixed order so A+B and B+A read the same.
    const ids = [body.person1_id, body.person2_id].sort();

    const found = await queryOne<{ n: number }>(
      "SELECT count(*)::int AS n FROM form_responses WHERE id = ANY($1::uuid[]) AND NOT is_placeholder",
      [ids]
    );
    if (found?.n !== 2) {
      return RaftResponse.notFound(
        "Both people must have submitted the form before they can be paired"
      );
    }

    const taken = await queryOne<{ id: string }>(
      "SELECT id FROM manual_match_pairs WHERE person1_id = ANY($1::uuid[]) OR person2_id = ANY($1::uuid[]) LIMIT 1",
      [ids]
    );
    if (taken) return RaftResponse.json({ error: ALREADY_PAIRED }, 409);

    let pairId: string;
    try {
      const inserted = await queryOne<{ id: string }>(
        "INSERT INTO manual_match_pairs (person1_id, person2_id) VALUES ($1, $2) RETURNING id",
        ids
      );
      pairId = inserted!.id;
    } catch (error) {
      if (isPgError(error, PG_UNIQUE_VIOLATION))
        return RaftResponse.json({ error: ALREADY_PAIRED }, 409);
      throw error;
    }

    const pair = await queryOne<PairRow>(`${PAIR_SELECT} WHERE mp.id = $1`, [pairId]);
    return RaftResponse.ok({ success: true, pair: pair ? toPair(pair) : null });
  },
  { admin: true }
);

export const DELETE = withAuth(
  async (request) => {
    const id = new URL(request.url).searchParams.get("id");
    if (!isUuid(id)) {
      return RaftResponse.badRequest(undefined, "Pair ID is required");
    }

    const pairingWindowError = await ensurePairingWindow();
    if (pairingWindowError) return pairingWindowError;

    const deleted = await queryOne<{ id: string }>(
      "DELETE FROM manual_match_pairs WHERE id = $1 RETURNING id",
      [id]
    );
    if (!deleted) return RaftResponse.notFound("Manual pair not found");

    return RaftResponse.ok({ success: true });
  },
  { admin: true }
);
