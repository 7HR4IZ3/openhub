import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalQuery } from "./_generated/server";
import { githubApi } from "./github";
import { userToken } from "./githubTokens";
import { gistToOriginal, parseGistId, type RawGist } from "../lib/gists";

/** The signed-in person's GitHub account id, for checking a gist is theirs. */
export const githubIdOf = internalQuery({
  args: { userId: v.id("users") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { userId }) => (await ctx.db.get(userId))?.githubId ?? null,
});

/**
 * Reads one of the signed-in person's public gists for Write's "your own
 * code" field (F55, 8.6): the first file's name, language and text. The
 * post is checked like typed code when it is published; this only fills the
 * field.
 */
export const importGist = action({
  args: { link: v.string() },
  returns: v.object({ title: v.union(v.string(), v.null()), language: v.string(), code: v.string() }),
  handler: async (ctx, { link }) => {
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) throw new ConvexError("Sign in to import a gist.");
    const id = parseGistId(link.slice(0, 300));
    if (id === null) throw new ConvexError("That isn't a gist link.");
    const githubId = await ctx.runQuery(internal.gists.githubIdOf, { userId });
    if (githubId === null) throw new ConvexError("Sign in to import a gist.");
    // Counts against the same limit as fetching code: it may use the server's token.
    await ctx.runMutation(internal.quote.spendFetch, { userId, count: 1 });
    let res: Response;
    try {
      res = await githubApi(`https://api.github.com/gists/${id}`, await userToken(ctx, userId));
    } catch {
      throw new ConvexError("GitHub didn't answer. Try again in a while.");
    }
    if (res.status === 404) throw new ConvexError("That gist wasn't found.");
    if (!res.ok) throw new ConvexError("GitHub didn't answer. Try again in a while.");
    const result = gistToOriginal((await res.json()) as RawGist, githubId);
    if ("error" in result) throw new ConvexError(result.error);
    return result;
  },
});
