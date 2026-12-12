import { RaftResponse } from '@uw-datasci/raft';
import { supabase } from '@/lib/supabase';
import { withAuth } from '@/lib/auth/api';
import { dbFailure } from '@/lib/api/db-failure';

const ROUTE = '/api/user/history';

interface PreviousMatchRow {
  id: string;
  person1_email: string | null;
  person2_email: string | null;
  similarity_score: number | null;
  emoji: string | null;
  created_at: string;
}

/**
 * The signed-in person's past matches across every round.
 *
 * Looked up by email rather than response id: responses are deleted when a round
 * resets, so someone returning for a new round has a new id but the same email.
 * A partner whose response has since been deleted still appears, without details.
 */
export const GET = withAuth(async (_request, _context, user) => {
  const userEmail = (user.email ?? '').trim().toLowerCase();
  if (!userEmail) {
    return RaftResponse.badRequest(undefined, "Your account does not have an email address");
  }

  const quoted = `"${userEmail.replace(/["\\]/g, '\\$&')}"`;
  const { data: rows, error: matchesError } = await supabase
    .from('previous_matches')
    .select('id, person1_email, person2_email, similarity_score, emoji, created_at')
    .or(`person1_email.eq.${quoted},person2_email.eq.${quoted}`)
    .order('created_at', { ascending: false });

  if (matchesError) return dbFailure("Failed to fetch previous matches", matchesError, ROUTE);

  const history = (rows ?? []) as PreviousMatchRow[];
  if (history.length === 0) {
    return RaftResponse.ok({ matches: [], message: "No previous matches found" });
  }

  const partnerEmailOf = (row: PreviousMatchRow) =>
    ((row.person1_email ?? '').toLowerCase() === userEmail ? row.person2_email : row.person1_email) ?? '';

  const partnerEmails = Array.from(new Set(history.map(partnerEmailOf).filter(Boolean)));
  const { data: partners, error: partnersError } = await supabase
    .from('form_responses')
    .select('email, name, social_media_links, program, year')
    .in('email', partnerEmails);

  if (partnersError) return dbFailure("Failed to fetch matched users", partnersError, ROUTE);

  const partnerByEmail = new Map((partners ?? []).map((p) => [(p.email ?? '').toLowerCase(), p]));

  const matches = history.map((row) => {
    const partner = partnerByEmail.get(partnerEmailOf(row).toLowerCase());
    return {
      matchedUserId: row.id,
      name: partner?.name || 'Former participant',
      social_media_links: partner?.social_media_links || '',
      program: partner?.program || 'Unknown',
      year: partner?.year || 'Unknown',
      similarity_score: row.similarity_score ?? 0,
      emoji: row.emoji || '🤝',
    };
  });

  return RaftResponse.ok({ matches, message: "Previous matches retrieved successfully" });
});
