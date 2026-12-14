/**
 * Importing a gist as your own code (F55, 8.6). Pure, shared by the Convex
 * action that reads the gist and the browser, so it imports nothing with a
 * runtime.
 */
import { MAX_ORIGINAL_FILE_BYTES, originalFromFile, type OriginalCode } from "./source";

/** A gist's id: GitHub's are hex, 20 or 32 characters. */
const GIST_ID = /^[0-9a-f]{20,40}$/i;

/**
 * The id in a gist link (`https://gist.github.com/<login>/<id>`, with or
 * without the scheme, a login, `#file-…` or `/raw/…`) or a bare id. Null
 * for anything else.
 */
export function parseGistId(input: string): string | null {
  const text = input.trim();
  if (GIST_ID.test(text)) return text.toLowerCase();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.hostname.toLowerCase() !== "gist.github.com") return null;
  const parts = url.pathname.split("/").filter(Boolean);
  const id = parts.length >= 2 && !GIST_ID.test(parts[0]!) ? parts[1] : parts[0];
  return id && GIST_ID.test(id) ? id.toLowerCase() : null;
}

/** What `GET /gists/{id}` answers, as far as an import reads it. */
export type RawGist = {
  public?: boolean;
  owner?: { id?: number; login?: string } | null;
  files?: Record<string, { filename?: string; content?: string; truncated?: boolean; size?: number } | null>;
};

/**
 * A gist as your own code: its first file's name, language and text, only
 * when the gist is public and is `githubId`'s own. An original snippet is
 * the author's own code, so someone else's gist can't become one.
 */
export function gistToOriginal(gist: RawGist, githubId: string): OriginalCode | { error: string } {
  if (gist.public !== true) return { error: "Only public gists can be imported." };
  if (gist.owner?.id === undefined || String(gist.owner.id) !== githubId) {
    return { error: "Only your own gists can be imported as your code." };
  }
  const file = Object.values(gist.files ?? {}).find((f) => f && typeof f.content === "string");
  if (!file || typeof file.content !== "string") return { error: "That gist has no text file." };
  if (file.truncated || (file.size ?? file.content.length) > MAX_ORIGINAL_FILE_BYTES) {
    return { error: "That gist's file is too large. Your own code can be at most 200 lines." };
  }
  return originalFromFile(file.filename ?? "gist", file.content);
}
