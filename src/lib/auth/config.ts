/**
 * Server-side auth configuration for the shared uwdatascience.ca Supabase
 * Auth project. The app's own data lives in Neon (src/lib/db.ts); Supabase
 * is only used to read/verify the session cookie set by the main club site
 * and to read the club `profiles` table.
 *
 * No "server-only" import here: the proxy (src/proxy.ts) also needs
 * these values. Never import this from client components.
 */

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const authConfig = {
  get supabaseUrl() {
    return requireEnv("SUPABASE_URL");
  },
  get supabasePublishableKey() {
    return requireEnv("SUPABASE_PUBLISHABLE_KEY");
  },
  get mainSiteUrl() {
    return requireEnv("NEXT_PUBLIC_MAIN_SITE_URL");
  },
};
