import { RaftResponse } from '@uw-datasci/raft';
import { supabase } from '@/lib/supabase';
import { withAuth } from '@/lib/auth/api';
import { dbFailure } from '@/lib/api/db-failure';
import { getFallbackConversationStarters, parseConversationStarters } from '@/lib/matchmaker/conversationStarterData';

const ROUTE = '/api/user/match';

export const GET = withAuth(async (_request, _context, user) => {
  console.log('[User Match API] Fetching user match...');

  const userEmail = user.email;
  console.log('[User Match API] User email from session:', userEmail);

  // Find the user's form response ID (UUID)
  const { data: userFormData, error: userError } = await supabase
    .from('form_responses')
    .select('id')
    .eq('email', userEmail)
    .single();

  if (userError || !userFormData) {
    console.error('[User Match API] User not found in form_responses:', userError);
    return RaftResponse.json({
      error: "User not found in form responses. Please submit the form first.",
      userEmail: userEmail
    }, 404);
  }

  const userUUID = userFormData.id;
  console.log('[User Match API] User UUID from form_responses:', userUUID);

  // Find the user's match using UUIDs
  const { data: match, error: matchError } = await supabase
    .from('curr_matches')
    .select('*')
    .or(`person1_id.eq.${userUUID},person2_id.eq.${userUUID}`)
    .single();

  if (matchError) {
    if (matchError.code === 'PGRST116') {
      // No match found
      console.log('[User Match API] No match found for user');
      return RaftResponse.json({
        error: "No match found. Please wait for the matching process to complete.",
        userEmail: userEmail
      }, 404);
    }
    return dbFailure("Failed to fetch match", matchError, ROUTE);
  }

  // Determine which person the user is (person1 or person2)
  const isPerson1 = match.person1_id === userUUID;
  const matchedPersonId = isPerson1 ? match.person2_id : match.person1_id;

  // Get the matched person's details
  const { data: matchedPerson, error: personError } = await supabase
    .from('form_responses')
    .select('id, name, email, pronouns, program, year, social_media_links')
    .eq('id', matchedPersonId)
    .single();

  if (personError) return dbFailure("Failed to fetch matched person details", personError, ROUTE);
  if (!matchedPerson) {
    return RaftResponse.serverError(
      new Error("Failed to fetch matched person details"),
      "Failed to fetch matched person details",
      { route: ROUTE, reason: "matched person missing" }
    );
  }

  console.log('[User Match API] Successfully fetched match:', {
    matchId: match.id,
    similarityScore: match.similarity_score,
    emoji: match.emoji,
    matchedPerson: matchedPerson.name
  });

  return RaftResponse.ok({
    success: true,
    match: {
      id: match.id,
      similarity_score: match.similarity_score,
      emoji: match.emoji,
      conversation_starters: parseConversationStarters(match.conversation_starters) ?? getFallbackConversationStarters(),
      matched_person: {
        name: matchedPerson.name,
        email: matchedPerson.email,
        pronouns: matchedPerson.pronouns,
        program: matchedPerson.program,
        year: matchedPerson.year,
        social_media_links: matchedPerson.social_media_links
      }
    }
  });
});
