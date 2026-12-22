import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '../../shared/const.js';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
const t = initTRPC.context().create({
  transformer: superjson
});
export const router = t.router;
export const publicProcedure = t.procedure;
const requireUser = t.middleware(async opts => {
  const {
    ctx,
    next
  } = opts;
  if (!ctx.user) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: UNAUTHED_ERR_MSG
    });
  }
  if (ctx.user.dbUnavailable || ctx.user.id == null) {
    // Signed in via Supabase, but the local database user row could not be
    // loaded/created, so there is no numeric user.id to scope rows by.
    // Fail clearly instead of querying with a null userId.
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "You are signed in, but the database is currently unavailable, so history and workspace features cannot load. Please try again later."
    });
  }
  return next({
    ctx: {
      ...ctx,
      user: ctx.user
    }
  });
});
export const protectedProcedure = t.procedure.use(requireUser);
export const adminProcedure = t.procedure.use(t.middleware(async opts => {
  const {
    ctx,
    next
  } = opts;
  if (!ctx.user || ctx.user.role !== 'admin') {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: NOT_ADMIN_ERR_MSG
    });
  }
  return next({
    ctx: {
      ...ctx,
      user: ctx.user
    }
  });
}));