/**
 * The only place that may import the raw `mutation` and `internalMutation`.
 * Everything else imports them from here, so every write runs the triggers in
 * `convex/triggers.ts` (ESLint enforces this).
 */
import { customCtx, customMutation } from "convex-helpers/server/customFunctions";
import {
  internalMutation as rawInternalMutation,
  mutation as rawMutation,
} from "./_generated/server";
import { triggers } from "./triggers";

export const mutation = customMutation(rawMutation, customCtx(triggers.wrapDB));
export const internalMutation = customMutation(rawInternalMutation, customCtx(triggers.wrapDB));

/** For data migrations: triggers keep counts, but nobody is notified. */
export const quietInternalMutation = customMutation(
  rawInternalMutation,
  customCtx((ctx) => triggers.wrapDB({ ...ctx, quiet: true })),
);
