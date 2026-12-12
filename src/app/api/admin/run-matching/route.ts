import { RaftResponse } from "@uw-datasci/raft";
import { query, queryOne, withTransaction } from "@/lib/db";
import { withAuth } from "@/lib/auth/api";
import { getSessionState, lockSessionState } from "@/lib/settings";
import { addConversationStarters } from "@/lib/matchmaker/addConversationStarters";
import {
  updateFormResponsesTableWithVectorEmbeddings,
  handleOddParticipant,
  matchParticipants,
  replaceCurrMatches,
} from "@/lib/matchmaker/embeddings";

// Local embedding model is CPU-bound and starter generation is bounded (see
// GENERATION_BUDGET_MS); give both the full Hobby-plan ceiling instead of the 10s default.
export const maxDuration = 60;

// Pool of unique emojis for matches (exactly 100 emojis)
const EMOJI_POOL = [
  "💖",
  "💕",
  "💙",
  "💚",
  "💛",
  "💜",
  "🧡",
  "❤️",
  "🩷",
  "🩵",
  "💗",
  "💓",
  "💞",
  "💝",
  "💘",
  "💌",
  "❣️",
  "💟",
  "♥️",
  "🫶",
  "🤝",
  "👥",
  "🤗",
  "✨",
  "⭐",
  "🌟",
  "💫",
  "🌠",
  "🎯",
  "🎪",
  "🎨",
  "🎭",
  "🎬",
  "🎮",
  "🎲",
  "🎰",
  "🎳",
  "🎹",
  "🎺",
  "🎸",
  "🌈",
  "🌸",
  "🌺",
  "🌻",
  "🌼",
  "🌷",
  "🌹",
  "🥀",
  "🏵️",
  "💐",
  "🍀",
  "🍃",
  "🍂",
  "🍁",
  "🌿",
  "🪴",
  "🌱",
  "🌾",
  "🌵",
  "🎄",
  "🦋",
  "🐝",
  "🐞",
  "🦗",
  "🐢",
  "🐠",
  "🐟",
  "🐡",
  "🐙",
  "🦀",
  "🦞",
  "🦐",
  "🦑",
  "🦪",
  "🐚",
  "🪸",
  "🐌",
  "🦎",
  "🐸",
  "🦆",
  "🍕",
  "🍔",
  "🌮",
  "🌯",
  "🥙",
  "🥗",
  "🍝",
  "🍜",
  "🍲",
  "🍛",
  "🍣",
  "🍱",
  "🍙",
  "🍘",
  "🥟",
  "🥠",
  "🥡",
  "🍦",
  "🍧",
  "🧋",
];

// Shuffle function to randomize emoji order
function shuffleArray<T>(array: T[]): T[] {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

// Generate unique emojis for all matches
function generateUniqueEmojis(matchCount: number): string[] {
  // Shuffle the emoji pool to ensure random distribution
  const shuffledEmojis = shuffleArray(EMOJI_POOL);

  // If we need more emojis than available, cycle through the pool
  const emojis: string[] = [];
  for (let i = 0; i < matchCount; i++) {
    emojis.push(shuffledEmojis[i % shuffledEmojis.length]);
  }

  return emojis;
}

/**
 * Builds this round's draft matches. Safe to re-run while the round is in
 * matching_in_progress: each run replaces curr_matches, and nothing is written
 * to previous_matches until the admin releases matches.
 */
export const POST = withAuth(
  async () => {
    const state = await getSessionState();
    if (state !== "matching_in_progress") {
      return RaftResponse.json(
        {
          error: "Matching can only be run when session state is matching_in_progress",
          currentState: state,
        },
        400
      );
    }

    const participants = await queryOne<{ n: number }>(
      "SELECT count(*)::int AS n FROM form_responses WHERE NOT is_placeholder"
    );
    const participantCount = participants?.n ?? 0;
    if (participantCount < 2) {
      return RaftResponse.json(
        { error: "Need at least 2 participants to run matching", participantCount },
        400
      );
    }

    // Manual pairs reference responses by FK (cascade on delete), so they are always valid people.
    const manualPairs = await query<{ person1_id: string; person2_id: string }>(
      "SELECT person1_id, person2_id FROM manual_match_pairs"
    );

    // Placeholder first, so a newly added one gets an embedding too.
    await handleOddParticipant();
    await updateFormResponsesTableWithVectorEmbeddings();

    const matches = await matchParticipants(manualPairs);
    const uniqueEmojis = generateUniqueEmojis(matches.length);
    const matchesWithEmojis = matches.map((match, index) => ({
      ...match,
      emoji: uniqueEmojis[index],
    }));

    // Up to ~30s of LLM calls - kept outside the transaction so no locks are held meanwhile.
    const matchesWithStarters = await addConversationStarters(matchesWithEmojis);

    const saved = await withTransaction(async (tx) => {
      // The admin may have reset the round while matching ran; don't write into a new round.
      if ((await lockSessionState(tx)) !== "matching_in_progress") return null;
      return replaceCurrMatches(matchesWithStarters, tx);
    });

    if (!saved) {
      return RaftResponse.json(
        { error: "The round changed while matching was running; nothing was saved" },
        409
      );
    }

    if (saved.length === 0) {
      return RaftResponse.ok({
        message: "No matches generated - all participants may have already been matched",
        matchCount: 0,
      });
    }

    return RaftResponse.ok({
      success: true,
      message: `Successfully generated ${saved.length} matches`,
      matchCount: saved.length,
      matches: saved,
    });
  },
  { admin: true }
);
