/**
 * Env vars the server can't run without. Checked once when the server starts,
 * so a missing secret fails `pnpm dev` or the deploy right away instead of on
 * the first request that reads it. Vars with a fallback in code (LLM_API_KEY,
 * ANTHROPIC_MODEL, RAFT_*) are not listed.
 */
const REQUIRED_ENV = [
  "DATABASE_URL",
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_MAIN_SITE_URL",
] as const;

function validateEnv() {
  const missing = REQUIRED_ENV.filter((name) => !process.env[name]?.trim());
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
}

export function register() {
  // Raft opens a pg pool - Node runtime only.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // `next build` loads the app without runtime secrets; only check a running server.
  if (process.env.NEXT_PHASE !== "phase-production-build") validateEnv();

  process.env.RAFT_APP_NAME ??= "speed-dataing";

  if (process.env.NODE_ENV === "production" && !process.env.RAFT_DATABASE_URL) {
    console.warn("[raft] RAFT_DATABASE_URL is not set - errors will not be quarantined");
  }
}
