import { RaftResponse } from "@uw-datasci/raft";
import { supabase } from "@/lib/supabase";
import { withAuth } from "@/lib/auth/api";
import { dbFailure } from "@/lib/api/db-failure";

const ROUTE = "/api/admin/responses";

export const GET = withAuth(async (request) => {
  const { searchParams } = new URL(request.url);
  const page = parseInt(searchParams.get('page') || '1');
  const limit = parseInt(searchParams.get('limit') || '20');
  const search = searchParams.get('search') || '';
  const sortBy = searchParams.get('sortBy') || 'created_at';
  const sortOrder = searchParams.get('sortOrder') || 'desc';

  console.log('[Admin Responses API] Fetching form responses with params:', { page, limit, search, sortBy, sortOrder });

  const { data: manualPairs, error: manualPairsError } = await supabase
    .from('manual_match_pairs')
    .select('person1_id, person2_id');

  if (manualPairsError) return dbFailure("Failed to fetch form responses", manualPairsError, ROUTE);

  const reservedParticipantIds = Array.from(
    new Set((manualPairs || []).flatMap((pair) => [pair.person1_id, pair.person2_id]))
  );

  let query = supabase
    .from('form_responses')
    .select('*', { count: 'exact' });

  if (reservedParticipantIds.length > 0) {
    query = query.not('id', 'in', `(${reservedParticipantIds.join(',')})`);
  }

  // Add search filter if provided
  if (search) {
    console.log('[Admin Responses API] Applying search filter:', search);
    // Search in common fields that exist in form_responses table
    query = query.or(`name.ilike.%${search}%,email.ilike.%${search}%,program.ilike.%${search}%,year.ilike.%${search}%,career.ilike.%${search}%,pronouns.ilike.%${search}%`);
  }

  // Add sorting - try created_at first, fallback to id if created_at doesn't exist
  console.log('[Admin Responses API] Applying sorting:', { sortBy, sortOrder });
  try {
    query = query.order(sortBy, { ascending: sortOrder === 'asc' });
  } catch {
    console.log('[Admin Responses API] Sort column not available, using default sorting');
    query = query.order('id', { ascending: false });
  }

  // Add pagination
  const from = (page - 1) * limit;
  const to = from + limit - 1;
  query = query.range(from, to);

  console.log('[Admin Responses API] Executing query with pagination:', { from, to });

  const result = await query;
  let responses = result.data;
  const error = result.error;
  let count = result.count;

  if (error) {
    console.error('[Admin Responses API] Error fetching form responses:', error);
    
    // Try a simpler query without sorting if the original fails
    console.log('[Admin Responses API] Trying fallback query without sorting...');
    let fallbackQuery = supabase
      .from('form_responses')
      .select('*', { count: 'exact' })
      .range(from, to);

    if (reservedParticipantIds.length > 0) {
      fallbackQuery = fallbackQuery.not('id', 'in', `(${reservedParticipantIds.join(',')})`);
    }

    const { data: fallbackResponses, error: fallbackError, count: fallbackCount } =
      await fallbackQuery;

    if (fallbackError) return dbFailure("Failed to fetch form responses", fallbackError, ROUTE);

    console.log('[Admin Responses API] Fallback query successful:', { count: fallbackResponses?.length });
    responses = fallbackResponses;
    count = fallbackCount;
  }

  const totalPages = Math.ceil((count || 0) / limit);

  const resultObj = {
    responses: responses || [],
    pagination: {
      currentPage: page,
      totalPages,
      totalCount: count || 0,
      limit,
      hasNext: page < totalPages,
      hasPrev: page > 1
    },
    filters: {
      search,
      sortBy,
      sortOrder
    }
  };

  console.log('[Admin Responses API] Form responses fetched successfully:', { 
    count: responses?.length, 
    totalPages, 
    totalCount: count,
    sampleResponse: responses && responses.length > 0 ? Object.keys(responses[0]) : []
  });

  return RaftResponse.ok(resultObj);
}, { admin: true }); 