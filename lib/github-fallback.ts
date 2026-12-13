/**
 * Which GitHub token a call uses, kept apart from `lib/github.ts` so it can
 * be tested. The server token is tried first, so most answers come from the
 * shared cache; the signed-in person's own token (no repository scope) is
 * used when the server token is rate-limited, or first for search, whose
 * small per-token limit the server token would soon use up. A token GitHub
 * rejects (401) is forgotten.
 */
export type TokenChoice = {
  server: string | null;
  /** The person's token, looked up only if needed. */
  user: () => Promise<string | null>;
  dropUser: () => Promise<void>;
  userFirst?: boolean;
};

export function isRateLimited(res: Response): boolean {
  return (res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0";
}

export async function callWithFallback(
  call: (token: string | null) => Promise<Response>,
  { server, user, dropUser, userFirst = false }: TokenChoice,
): Promise<Response> {
  const tryUser = async (): Promise<Response | null> => {
    const token = await user();
    if (!token) return null;
    const res = await call(token);
    if (res.status === 401) {
      await dropUser();
      return null;
    }
    return res;
  };
  if (userFirst) {
    const res = await tryUser();
    if (res && !isRateLimited(res)) return res;
    return call(server);
  }
  const res = await call(server);
  if (!isRateLimited(res)) return res;
  return (await tryUser()) ?? res;
}
