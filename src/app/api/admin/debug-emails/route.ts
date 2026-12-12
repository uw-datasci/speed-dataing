import { RaftResponse } from "@uw-datasci/raft";
import { supabase } from "@/lib/supabase";
import { withAuth } from "@/lib/auth/api";
import { dbFailure } from "@/lib/api/db-failure";

export const GET = withAuth(
  async () => {
    console.log("[Debug Emails API] Checking form_responses table structure...");

    // Get a sample of form responses to see the actual structure
    const { data: sampleResponses, error: sampleError } = await supabase
      .from("form_responses")
      .select("*")
      .limit(5);

    if (sampleError) {
      return dbFailure("Failed to fetch sample responses", sampleError, "/api/admin/debug-emails");
    }

    // Get column information (try RPC, fallback if not available)
    let columnInfo = null;
    let columnError = null;
    try {
      const { data, error } = await supabase.rpc("get_table_columns", {
        table_name: "form_responses",
      });
      columnInfo = data;
      columnError = error;
    } catch (rpcError) {
      console.error("[Debug Emails API] RPC not available:", rpcError);
      columnError = "RPC not available";
    }

    // Count total responses
    const { count: totalCount, error: countError } = await supabase
      .from("form_responses")
      .select("*", { count: "exact", head: true });

    const result = {
      sampleResponses: sampleResponses || [],
      columnInfo: columnInfo || "RPC not available",
      totalCount: totalCount || 0,
      sampleColumns:
        sampleResponses && sampleResponses.length > 0 ? Object.keys(sampleResponses[0]) : [],
      errors: {
        sampleError: null,
        columnError: columnError ? String(columnError) : null,
        countError: countError ? String(countError) : null,
      },
    };

    console.log("[Debug Emails API] Debug info:", result);

    return RaftResponse.ok(result);
  },
  { admin: true },
);
