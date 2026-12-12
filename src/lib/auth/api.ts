import "server-only";

import type { NextRequest } from "next/server";
import {
  RaftResponse,
  withRaft,
  type RaftRouteContext,
  type RaftRouteHandler,
} from "@uw-datasci/raft";
import { getAuthenticatedUser, type AuthenticatedUser } from "./session";

type GuardedHandler<C extends RaftRouteContext> = (
  request: NextRequest,
  context: C,
  user: AuthenticatedUser,
) => Response | Promise<Response>;

/**
 * Route-handler guard built on `withRaft`, so every guarded route also gets
 * error quarantine. Resolves the caller once and passes it as the third
 * argument:
 *
 *   export const GET = withAuth(async (_req, _ctx, user) => { ... });
 *   export const PUT = withAuth(handler, { admin: true });
 *
 * Signed-out callers get 401 `{ error: "Unauthenticated" }`; non-admins on an
 * admin route get 403 `{ error: "Admin access required" }`.
 */
export function withAuth<C extends RaftRouteContext = RaftRouteContext>(
  handler: GuardedHandler<C>,
  options?: { admin?: boolean },
): RaftRouteHandler<C> {
  return withRaft<C>(async (request, context) => {
    const user = await getAuthenticatedUser();
    if (!user) return RaftResponse.unauthorized(undefined, "Unauthenticated");
    if (options?.admin && !user.isAdmin) {
      return RaftResponse.forbidden(undefined, "Admin access required");
    }
    return handler(request, context, user);
  });
}
