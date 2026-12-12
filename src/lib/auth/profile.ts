import "server-only";

import { cache } from "react";
import { createAuthServerClient } from "./supabase-server";

export interface Profile {
  firstName: string | null;
  lastName: string | null;
  watIam: string | null;
}

interface ProfileRow {
  first_name: string | null;
  last_name: string | null;
  wat_iam: string | null;
}

/**
 * Reads the user's profile from the main club site's `profiles` table (same
 * Supabase project as SSO, scoped by RLS to the caller). Returns null if the
 * profile doesn't exist yet (the user hasn't finished onboarding on the main site).
 *
 * Wrapped in React's `cache()` so callers in the same request share one round trip.
 */
export const getProfile = cache(async (userId: string): Promise<Profile | null> => {
  const supabase = await createAuthServerClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("first_name, last_name, wat_iam")
    .eq("id", userId)
    .maybeSingle<ProfileRow>();

  if (error || !data) return null;
  return { firstName: data.first_name, lastName: data.last_name, watIam: data.wat_iam };
});

/** "First Last" from the club profile, or null when neither part is set. */
export function profileFullName(profile: Profile | null): string | null {
  if (!profile) return null;
  const name = [profile.firstName, profile.lastName].filter(Boolean).join(" ");
  return name || null;
}
