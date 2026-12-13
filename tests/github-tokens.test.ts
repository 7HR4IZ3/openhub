import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { acceptableScopes, CONNECT_PATH } from "@/convex/githubTokens";
import { callWithFallback } from "@/lib/github-fallback";
import { asUser, lines, makeUser, ref, setup, type T } from "./helpers";

const SITE = "https://openhub.example";

beforeEach(() => {
  vi.stubEnv("GITHUB_TOKEN_KEY", "test-key-0123456789");
  vi.stubEnv("SITE_URL", SITE);
  vi.stubEnv("AUTH_GITHUB_CLIENT_ID", "client-id");
  vi.stubEnv("AUTH_GITHUB_CLIENT_SECRET", "client-secret");
  vi.stubEnv("CONVEX_SITE_URL", "https://deploy.convex.site");
  vi.stubEnv("OPENHUB_SERVER_SECRET", "server-secret");
  vi.stubEnv("GITHUB_API_TOKEN", "server-token");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

type Seen = { url: string; auth: string | null; body?: string };

/** GitHub as the connect callback and the publish path see it. */
function stubGitHubOAuth(opts: {
  githubId: string;
  scopes?: string;
  files?: Record<string, string>;
  /** Tokens GitHub answers 401 for. */
  revoked?: string[];
}) {
  const seen: Seen[] = [];
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    const auth = headers.get("authorization");
    seen.push({ url, auth, body: init?.body ? String(init.body) : undefined });
    if (url === "https://github.com/login/oauth/access_token") {
      return Response.json({ access_token: "gho_person", token_type: "bearer" });
    }
    if (auth && opts.revoked?.some((t) => auth === `Bearer ${t}`)) return new Response("", { status: 401 });
    if (url === "https://api.github.com/user") {
      return Response.json(
        { id: Number(opts.githubId) },
        { headers: { "x-oauth-scopes": opts.scopes ?? "read:user, user:email" } },
      );
    }
    const raw = url.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/[0-9a-f]{40}\/(.+)$/);
    if (raw) {
      const text = opts.files?.[`${raw[1]}/${raw[2]}/${raw[3]}`];
      return text === undefined ? new Response("", { status: 404 }) : new Response(text);
    }
    const repo = url.match(/^https:\/\/api\.github\.com\/repos\/([^/]+)\/([^/]+)$/);
    if (repo) {
      return Response.json({ name: repo[2], owner: { login: repo[1] }, private: false, license: null });
    }
    return new Response("", { status: 404 });
  });
  return seen;
}

async function githubIdOf(t: T, userId: Id<"users">) {
  return (await t.run((ctx) => ctx.db.get(userId)))!.githubId;
}

/** Runs the whole connect round trip for `userId`, returning the callback's response. */
async function connect(t: T, userId: Id<"users">, query = "code=abc") {
  const url = await asUser(t, userId).action(api.githubTokens.startConnect, { redirectTo: `${SITE}/compose` });
  const state = new URL(url!).searchParams.get("state")!;
  return { res: await t.fetch(`${CONNECT_PATH}?state=${encodeURIComponent(state)}&${query}`), state };
}

describe("connecting a person's own GitHub token", () => {
  it("is off without GITHUB_TOKEN_KEY", async () => {
    vi.stubEnv("GITHUB_TOKEN_KEY", "");
    const t = setup();
    const ana = await makeUser(t);
    expect(await asUser(t, ana).action(api.githubTokens.startConnect, { redirectTo: `${SITE}/` })).toBeNull();
    expect(await asUser(t, ana).query(api.githubTokens.status, {})).toEqual({ enabled: false, connected: false });
  });

  it("sends the browser to GitHub with sign-in's scopes and PKCE, back only to the site", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const url = new URL((await asUser(t, ana).action(api.githubTokens.startConnect, { redirectTo: `${SITE}/x` }))!);
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(url.searchParams.get("scope")).toBe("read:user user:email");
    expect(url.searchParams.get("redirect_uri")).toBe(`https://deploy.convex.site${CONNECT_PATH}`);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    await expect(
      asUser(t, ana).action(api.githubTokens.startConnect, { redirectTo: "https://evil.example/" }),
    ).rejects.toThrow("Invalid return address");
    await expect(t.action(api.githubTokens.startConnect, { redirectTo: `${SITE}/` })).rejects.toThrow("Sign in");
  });

  it("keeps the token encrypted, then uses it for that person's GitHub calls but never for raw files", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const seen = stubGitHubOAuth({ githubId: await githubIdOf(t, ana), files: { "acme/lib/a.ts": lines(5) } });
    const { res, state } = await connect(t, ana);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${SITE}/compose`);
    const exchange = seen.find((s) => s.url.includes("access_token"))!;
    expect(exchange.body).toContain("code_verifier=");
    const rows = await t.run((ctx) => ctx.db.query("githubTokens").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]!.ciphertext).not.toContain("gho_person");
    expect(await asUser(t, ana).query(api.githubTokens.status, {})).toEqual({ enabled: true, connected: true });
    // A replayed callback finds nothing.
    expect((await t.fetch(`${CONNECT_PATH}?state=${state}&code=abc`)).status).toBe(400);
    // Asked again from sign-in, there is nothing to do.
    expect(
      await asUser(t, ana).action(api.githubTokens.startConnect, { redirectTo: `${SITE}/`, onlyIfMissing: true }),
    ).toBeNull();

    seen.length = 0;
    await asUser(t, ana).action(api.posts.publish, {
      body: "Look",
      sources: [ref("a.ts", 1, 2)],
      replyToId: null,
      quoteOfId: null,
    });
    expect(seen.find((s) => s.url === "https://api.github.com/repos/acme/lib")?.auth).toBe("Bearer gho_person");
    expect(seen.find((s) => s.url.startsWith("https://raw.githubusercontent.com/"))?.auth).toBeNull();

    // Someone else's calls use the server token.
    const ben = await makeUser(t);
    seen.length = 0;
    await asUser(t, ben).action(api.posts.publish, {
      body: "Me too",
      sources: [ref("a.ts", 3, 4)],
      replyToId: null,
      quoteOfId: null,
    });
    expect(seen.find((s) => s.url === "https://api.github.com/repos/acme/lib")?.auth).toBe("Bearer server-token");
  });

  it("refuses a token for another GitHub account or with repository scopes", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHubOAuth({ githubId: "999999" });
    expect((await connect(t, ana)).res.status).toBe(302);
    stubGitHubOAuth({ githubId: await githubIdOf(t, ana), scopes: "read:user, repo" });
    expect((await connect(t, ana)).res.status).toBe(302);
    expect(await t.run((ctx) => ctx.db.query("githubTokens").collect())).toHaveLength(0);
    expect(acceptableScopes("")).toBe(true);
    expect(acceptableScopes("user:email,read:user")).toBe(true);
    expect(acceptableScopes("public_repo")).toBe(false);
  });

  it("carries on without a token when the person declines at GitHub", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const seen = stubGitHubOAuth({ githubId: await githubIdOf(t, ana) });
    const { res } = await connect(t, ana, "error=access_denied");
    expect(res.headers.get("location")).toBe(`${SITE}/compose`);
    expect(seen).toHaveLength(0);
  });

  it("forgets a token GitHub rejects and falls back to the server token", async () => {
    const t = setup();
    const ana = await makeUser(t);
    const revoked: string[] = [];
    const seen = stubGitHubOAuth({ githubId: await githubIdOf(t, ana), files: { "acme/lib/a.ts": lines(5) }, revoked });
    await connect(t, ana);
    expect(await t.run((ctx) => ctx.db.query("githubTokens").collect())).toHaveLength(1);
    // The person revokes OpenHub on GitHub.
    revoked.push("gho_person");
    seen.length = 0;
    await asUser(t, ana).action(api.posts.publish, {
      body: "Look",
      sources: [ref("a.ts", 1, 2)],
      replyToId: null,
      quoteOfId: null,
    });
    const meta = seen.filter((s) => s.url === "https://api.github.com/repos/acme/lib").map((s) => s.auth);
    expect(meta).toEqual(["Bearer gho_person", "Bearer server-token"]);
    expect(await t.run((ctx) => ctx.db.query("githubTokens").collect())).toHaveLength(0);
  });

  it("hands the token to the Next.js server only with the server secret, and forgets it on disconnect", async () => {
    const t = setup();
    const ana = await makeUser(t);
    stubGitHubOAuth({ githubId: await githubIdOf(t, ana) });
    await connect(t, ana);
    const as = asUser(t, ana);
    await expect(as.action(api.githubTokens.forServer, { secret: "wrong" })).rejects.toThrow("Not allowed");
    expect(await as.action(api.githubTokens.forServer, { secret: "server-secret" })).toBe("gho_person");
    expect(await t.action(api.githubTokens.forServer, { secret: "server-secret" })).toBeNull();
    vi.stubEnv("OPENHUB_SERVER_SECRET", "");
    await expect(as.action(api.githubTokens.forServer, { secret: "" })).rejects.toThrow("Not allowed");
    await as.action(api.githubTokens.disconnect, {});
    expect(await as.query(api.githubTokens.status, {})).toEqual({ enabled: true, connected: false });
  });
});

describe("callWithFallback", () => {
  const ok = () => new Response("{}");
  const limited = () => new Response("", { status: 403, headers: { "x-ratelimit-remaining": "0" } });

  it("uses the server token first and the person's only when it is rate-limited", async () => {
    const used: (string | null)[] = [];
    const user = vi.fn(async () => "mine");
    const res = await callWithFallback(
      async (token) => {
        used.push(token);
        return ok();
      },
      { server: "server", user, dropUser: async () => {} },
    );
    expect(res.ok).toBe(true);
    expect(used).toEqual(["server"]);
    expect(user).not.toHaveBeenCalled();

    used.length = 0;
    await callWithFallback(
      async (token) => {
        used.push(token);
        return token === "server" ? limited() : ok();
      },
      { server: "server", user, dropUser: async () => {} },
    );
    expect(used).toEqual(["server", "mine"]);
  });

  it("tries the person's token first for search, and drops one GitHub rejects", async () => {
    const used: (string | null)[] = [];
    const dropUser = vi.fn(async () => {});
    await callWithFallback(
      async (token) => {
        used.push(token);
        return token === "mine" ? new Response("", { status: 401 }) : ok();
      },
      { server: null, user: async () => "mine", dropUser, userFirst: true },
    );
    expect(used).toEqual(["mine", null]);
    expect(dropUser).toHaveBeenCalledOnce();
  });
});
