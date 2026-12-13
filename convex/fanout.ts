import { v } from "convex/values";
import { internalMutation } from "./functions";

/**
 * Writes a new top-level post into its readers' Following feeds. Enqueued on
 * the `fanout` workpool by the posts trigger. A no-op until the Following
 * feed lands (plan item 1.4).
 */
export const fanOutPost = internalMutation({
  args: { postId: v.id("posts") },
  returns: v.null(),
  handler: async () => null,
});
