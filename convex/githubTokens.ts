import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, env, httpAction, internalQuery, query, type ActionCtx } from "./_generated/server";
import { internalMutation } from "./functions";
import { getAuthUserId } from "@convex-dev/auth/server";
import { parseOrigins } from "../lib/source";
import type { UserToken } from "./github";

/*
 * People's own GitHub tokens (see docs/DECISIONS.md, "Each person's own
 * GitHub token"). After sign-in, Write's sign-in page sends the browser
 * through GitHub's authorize page once more, with the same OAuth app and the
 * same scopes as sign-in, so GitHub doesn't ask again. The callback below
 * exchanges the code here, checks that the token belongs to the person who
 * started the round trip and carries no repository scope, and keeps it
 * encrypted. The token never reaches a browser: Convex actions use it for
 * that person's GitHub calls, and the Next.js server asks for it with a
 * shared secret (`forServer`).
 */

/** The callback path. The OAuth app's callback URL must be a parent of it (`<CONVEX_SITE_URL>/oauth`). */
export const CONNECT_PATH = "/oauth/connect/github";
/** The same scopes as sign-in, so the authorize page passes straight through. */
export const CONNECT_SCOPES = ["read:user", "user:email"];
const CONNECT_TTL_MS = 10 * 60_000;

const enabled = () => Boolean(env.GITHUB_TOKEN_KEY);

// ------------------------------------------------------------------ crypto

const encoder = new TextEncoder();

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromBase64(s: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function sha256Hex(s: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(s)));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function tokenKey(): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", encoder.encode(`openhub-github-token:${env.GITHUB_TOKEN_KEY}`));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** Encrypts a token for one person: their id is bound in as additional data, so a row can't be moved to someone else. */
export async function sealToken(token: string, userId: Id<"users">): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(userId) },
    await tokenKey(),
    encoder.encode(token),
  );
  return { ciphertext: toBase64(new Uint8Array(sealed)), iv: toBase64(iv) };
}

async function openToken(row: { ciphertext: string; iv: string }, userId: Id<"users">): Promise<string | null> {
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(row.iv), additionalData: encoder.encode(userId) },
      await tokenKey(),
      fromBase64(row.ciphertext),
    );
    return new TextDecoder().decode(plain);
  } catch {
    // The key changed or the row was tampered with.
    return null;
  }
}

export function sameSecret(a: string, b: string): boolean {
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

// ------------------------------------------------------------------ storage

export const stored = internalQuery({
  args: { userId: v.id("users") },
  returns: v.union(v.object({ ciphertext: v.string(), iv: v.string() }), v.null()),
  handler: async (ctx, { userId }) => {
    const row = await ctx.db
      .query("githubTokens")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    return row ? { ciphertext: row.ciphertext, iv: row.iv } : null;
  },
});

export const save = internalMutation({
  args: { userId: v.id("users"), ciphertext: v.string(), iv: v.string(), scopes: v.string() },
  returns: v.null(),
  handler: async (ctx, { userId, ...fields }) => {
    const existing = await ctx.db
      .query("githubTokens")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (existing) await ctx.db.patch(existing._id, { ...fields, updatedAt: Date.now() });
    else await ctx.db.insert("githubTokens", { userId, ...fields, updatedAt: Date.now() });
    return null;
  },
});

export const remove = internalMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const existing = await ctx.db
      .query("githubTokens")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (existing) await ctx.db.delete(existing._id);
    return null;
  },
});

/**
 * The person's token, decrypted, for an action's GitHub calls; null when
 * they have none or the feature is off. `drop` forgets it, for when GitHub
 * rejects it (the person revoked the app).
 */
export async function userToken(ctx: ActionCtx, userId: Id<"users">): Promise<UserToken | null> {
  if (!enabled()) return null;
  const row = await ctx.runQuery(internal.githubTokens.stored, { userId });
  if (row === null) return null;
  const value = await openToken(row, userId);
  const drop = async () => {
    await ctx.runMutation(internal.githubTokens.remove, { userId });
  };
  if (value === null) {
    await drop();
    return null;
  }
  return { value, drop };
}

// ------------------------------------------------------------------ public API

/** Whether the signed-in person's GitHub token is connected, and whether connecting is possible at all. */
export const status = query({
  args: {},
  returns: v.union(v.object({ enabled: v.boolean(), connected: v.boolean() }), v.null()),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const row = await ctx.db
      .query("githubTokens")
      .withIndex("by_user", (q) => q.eq("userId", userId as Id<"users">))
      .unique();
    return { enabled: enabled(), connected: row !== null };
  },
});

export const insertConnect = internalMutation({
  args: { userId: v.id("users"), stateHash: v.string(), codeVerifier: v.string(), redirectTo: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    // One pending round trip per person: a new one replaces any left behind.
    const old = await ctx.db
      .query("githubConnects")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .take(10);
    for (const row of old) await ctx.db.delete(row._id);
    await ctx.db.insert("githubConnects", { ...args, expiresAt: Date.now() + CONNECT_TTL_MS });
    return null;
  },
});

/**
 * Starts the round trip that connects the signed-in person's GitHub token.
 * Returns GitHub's authorize URL to send the browser to, or null when there
 * is nothing to do (the feature is off, or `onlyIfMissing` and a token is
 * already kept). `redirectTo` must be on one of the `SITE_URL` origins.
 */
export const startConnect = action({
  args: { redirectTo: v.string(), onlyIfMissing: v.optional(v.boolean()) },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { redirectTo, onlyIfMissing }): Promise<string | null> => {
    if (!enabled()) return null;
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) throw new ConvexError("Sign in first.");
    let target: URL;
    try {
      target = new URL(redirectTo);
    } catch {
      throw new ConvexError("Invalid return address.");
    }
    if (!parseOrigins(env.SITE_URL ?? "http://localhost:3000").includes(target.origin)) {
      throw new ConvexError("Invalid return address.");
    }
    if (onlyIfMissing && (await ctx.runQuery(internal.githubTokens.stored, { userId })) !== null) return null;
    const state = randomToken();
    const codeVerifier = randomToken();
    await ctx.runMutation(internal.githubTokens.insertConnect, {
      userId,
      stateHash: await sha256Hex(state),
      codeVerifier,
      redirectTo: target.toString(),
    });
    const challenge = toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(codeVerifier))));
    const url = new URL("https://github.com/login/oauth/authorize");
    url.searchParams.set("client_id", env.AUTH_GITHUB_CLIENT_ID);
    url.searchParams.set("redirect_uri", callbackUrl());
    url.searchParams.set("scope", CONNECT_SCOPES.join(" "));
    url.searchParams.set("state", state);
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("allow_signup", "false");
    return url.toString();
  },
});

/** Forgets the signed-in person's token, and asks GitHub to revoke it. */
export const disconnect = action({
  args: {},
  returns: v.null(),
  handler: async (ctx): Promise<null> => {
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) return null;
    const token = await userToken(ctx, userId);
    await ctx.runMutation(internal.githubTokens.remove, { userId });
    if (token) {
      // Best effort: revoking this one token leaves the sign-in authorization alone.
      await fetch(`https://api.github.com/applications/${env.AUTH_GITHUB_CLIENT_ID}/token`, {
        method: "DELETE",
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "openhub",
          Authorization: `Basic ${btoa(`${env.AUTH_GITHUB_CLIENT_ID}:${env.AUTH_GITHUB_CLIENT_SECRET}`)}`,
        },
        body: JSON.stringify({ access_token: token.value }),
      }).catch(() => null);
    }
    return null;
  },
});

/**
 * The signed-in person's token, for the Next.js server's GitHub calls on
 * their behalf. Only answers with `OPENHUB_SERVER_SECRET`, which browsers
 * never have, so a token can't be read from a browser with a session alone.
 */
export const forServer = action({
  args: { secret: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { secret }): Promise<string | null> => {
    const expected = env.OPENHUB_SERVER_SECRET;
    if (!expected || !sameSecret(secret, expected)) throw new ConvexError("Not allowed.");
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId === null) return null;
    return (await userToken(ctx, userId))?.value ?? null;
  },
});

/** Called by the Next.js server when GitHub rejected the token it was given. */
export const dropForServer = action({
  args: { secret: v.string() },
  returns: v.null(),
  handler: async (ctx, { secret }): Promise<null> => {
    const expected = env.OPENHUB_SERVER_SECRET;
    if (!expected || !sameSecret(secret, expected)) throw new ConvexError("Not allowed.");
    const userId = await ctx.runQuery(internal.users.currentUserId, {});
    if (userId !== null) await ctx.runMutation(internal.githubTokens.remove, { userId });
    return null;
  },
});

// ------------------------------------------------------------------ callback

function callbackUrl(): string {
  return `${(env.CONVEX_SITE_URL ?? "").replace(/\/$/, "")}${CONNECT_PATH}`;
}

export const claimConnect = internalMutation({
  args: { stateHash: v.string() },
  returns: v.union(
    v.object({
      userId: v.id("users"),
      githubId: v.string(),
      codeVerifier: v.string(),
      redirectTo: v.string(),
      expired: v.boolean(),
    }),
    v.null(),
  ),
  handler: async (ctx, { stateHash }) => {
    const row = await ctx.db
      .query("githubConnects")
      .withIndex("by_state", (q) => q.eq("stateHash", stateHash))
      .unique();
    if (row === null) return null;
    await ctx.db.delete(row._id);
    const user = await ctx.db.get(row.userId);
    if (user === null) return null;
    return {
      userId: row.userId,
      githubId: user.githubId,
      codeVerifier: row.codeVerifier,
      redirectTo: row.redirectTo,
      expired: row.expiresAt < Date.now(),
    };
  },
});

/** Scopes a kept token may have. Anything that reaches repositories (`repo`, `public_repo`…) is refused. */
export function acceptableScopes(header: string | null): boolean {
  const scopes = (header ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return scopes.every((s) => CONNECT_SCOPES.includes(s));
}

const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to } });

/** GitHub's redirect back after the authorize page (`CONNECT_PATH`, routed in `convex/http.ts`). */
export const connectCallback = httpAction(async (ctx, request) => {
  const params = new URL(request.url).searchParams;
  const state = params.get("state");
  if (!enabled() || !state) return new Response("Not found.", { status: 404 });
  const pending = await ctx.runMutation(internal.githubTokens.claimConnect, { stateHash: await sha256Hex(state) });
  if (pending === null) {
    return new Response("This link has expired or was already used. Return to OpenHub.", { status: 400 });
  }
  const code = params.get("code");
  // Declined, expired or failed: the person carries on without a token of their own.
  if (pending.expired || params.get("error") || !code) return redirect(pending.redirectTo);
  try {
    const exchange = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.AUTH_GITHUB_CLIENT_ID,
        client_secret: env.AUTH_GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: callbackUrl(),
        code_verifier: pending.codeVerifier,
      }),
    });
    const tokens = (await exchange.json()) as { access_token?: unknown };
    const token = typeof tokens.access_token === "string" ? tokens.access_token : null;
    if (!exchange.ok || token === null) return redirect(pending.redirectTo);
    const me = await fetch("https://api.github.com/user", {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "openhub", Authorization: `Bearer ${token}` },
    });
    if (!me.ok) return redirect(pending.redirectTo);
    const scopes = me.headers.get("x-oauth-scopes");
    const profile = (await me.json()) as { id?: unknown };
    // The token must be the same GitHub account the person signed in with,
    // and must not reach any repository, public or private.
    if (String(profile.id) !== pending.githubId || !acceptableScopes(scopes)) return redirect(pending.redirectTo);
    const sealed = await sealToken(token, pending.userId);
    await ctx.runMutation(internal.githubTokens.save, { userId: pending.userId, ...sealed, scopes: scopes ?? "" });
  } catch (e) {
    console.error("GitHub connect failed:", e instanceof Error ? e.message : "unknown error");
  }
  return redirect(pending.redirectTo);
});
