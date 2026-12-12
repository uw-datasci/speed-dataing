import { RaftResponse } from "@uw-datasci/raft";
import { withAuth } from "@/lib/auth/api";
import { getProfile, profileFullName } from "@/lib/auth/profile";

export const GET = withAuth(async (_request, _context, user) => {
  const profile = await getProfile(user.id);
  const name = profileFullName(profile) ?? user.email ?? "Member";

  return RaftResponse.ok({
    id: user.id,
    name,
    email: user.email,
    watIam: profile?.watIam ?? null,
    role: user.role,
    isAdmin: user.isAdmin,
  });
});
