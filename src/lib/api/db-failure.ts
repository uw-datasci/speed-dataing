import "server-only";

import type { PostgrestError } from "@supabase/supabase-js";
import { RaftResponse } from "@uw-datasci/raft";

/**
 * 500 response for a Supabase call that returned `{ error }` instead of throwing.
 *
 * `title` is both the stable quarantine message (so repeats dedupe) and the
 * client-facing `error` field. PostgREST details go into the report context
 * only - never into the response body.
 */
export function dbFailure(title: string, error: PostgrestError, route: string) {
  return RaftResponse.serverError(new Error(title), title, {
    route,
    code: error.code,
    details: error.message,
    hint: error.hint,
  });
}
