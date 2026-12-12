import { RaftResponse } from "@uw-datasci/raft";
import { queryOne } from "@/lib/db";
import { withAuth } from "@/lib/auth/api";
import { getSessionState } from "@/lib/settings";
import {
  getFallbackConversationStarters,
  parseConversationStarters,
} from "@/lib/matchmaker/conversationStarterData";

interface MatchRow {
  id: string;
  similarity_score: number;
  emoji: string | null;
  conversation_starters: unknown;
  name: string;
  email: string;
  pronouns: string | null;
  program: string | null;
  year: string | null;
  social_media_links: string | null;
}

const NO_MATCH = {
  error: "No match found. Please wait for the matching process to complete.",
};

export const GET = withAuth(async (_request, _context, user) => {
  const me = await queryOne<{ id: string }>(
    "SELECT id FROM form_responses WHERE user_id = $1",
    [user.id]
  );
  if (!me) {
    return RaftResponse.json(
      { error: "User not found in form responses. Please submit the form first." },
      404
    );
  }

  // Matches can be re-run until they are released; never show a draft.
  if ((await getSessionState()) !== "matches_released") return RaftResponse.json(NO_MATCH, 404);

  const match = await queryOne<MatchRow>(
    `SELECT m.id, m.similarity_score, m.emoji, m.conversation_starters,
            p.name, p.email, p.pronouns, p.program, p.year, p.social_media_links
       FROM curr_matches m
       JOIN form_responses p
         ON p.id = CASE WHEN m.person1_id = $1 THEN m.person2_id ELSE m.person1_id END
      WHERE m.person1_id = $1 OR m.person2_id = $1
      LIMIT 1`,
    [me.id]
  );
  if (!match) return RaftResponse.json(NO_MATCH, 404);

  return RaftResponse.ok({
    success: true,
    match: {
      id: match.id,
      similarity_score: match.similarity_score,
      emoji: match.emoji,
      conversation_starters:
        parseConversationStarters(match.conversation_starters) ??
        getFallbackConversationStarters(),
      matched_person: {
        name: match.name,
        email: match.email,
        pronouns: match.pronouns,
        program: match.program,
        year: match.year,
        social_media_links: match.social_media_links,
      },
    },
  });
});
