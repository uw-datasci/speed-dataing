import { RaftResponse } from "@uw-datasci/raft";
import { withAuth } from "@/lib/auth/api";
import { getProfileName } from "@/lib/auth/profile";

export const GET = withAuth(async (_request, _context, user) => {
  const name = (await getProfileName(user.id)) ?? user.email ?? "Member";

  return RaftResponse.ok({
    id: user.id,
    name,
    email: user.email,
    role: user.role,
    isAdmin: user.isAdmin,
  });
});
