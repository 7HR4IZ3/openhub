/*
 * Tagging people (F54): the pure half of the `@` picker, shared by the
 * composers and `convex/mentions.ts`. Runtime-agnostic, like lib/source.ts.
 */

import { extractMentions } from "./source";

/** Suggestions shown at once. */
export const MENTION_SUGGESTIONS = 8;

/** People notified per post (`extractMentions`' limit in the posts trigger). */
export const MENTIONS_NOTIFIED = 10;

/** A GitHub login is at most 39 characters. */
const MAX_LOGIN = 39;

const LOGIN_CHAR = /[A-Za-z0-9-]/;

/** What may come right before `@`: the same rule as `extractMentions`. */
const BEFORE_AT = /[\w@/.-]/;

/** Whether `prefix` (text before a position) ends inside a code fence or an inline code span. */
export function insideCode(prefix: string): boolean {
  if ((prefix.match(/```/g)?.length ?? 0) % 2 === 1) return true;
  const line = prefix.slice(prefix.lastIndexOf("\n") + 1).replace(/```/g, "");
  return (line.match(/`/g)?.length ?? 0) % 2 === 1;
}

/**
 * The `@word` being typed at `caret`: where its `@` is and what follows it
 * up to the caret (perhaps nothing yet). Null when the caret isn't in one,
 * when the `@` is part of an email address or a path, or inside code.
 */
export function mentionAt(text: string, caret: number): { start: number; query: string } | null {
  if (caret < 1 || caret > text.length) return null;
  let at = caret - 1;
  while (at >= 0 && LOGIN_CHAR.test(text[at]!)) at -= 1;
  if (at < 0 || text[at] !== "@") return null;
  const query = text.slice(at + 1, caret);
  if (query.length > MAX_LOGIN || query.startsWith("-") || query.includes("--")) return null;
  if (at > 0 && BEFORE_AT.test(text[at - 1]!)) return null;
  if (insideCode(text.slice(0, at))) return null;
  return { start: at, query };
}

/**
 * Puts `@login` in place of the `@word` starting at `start` (all of it, even
 * past the caret), followed by a space unless one is already there. Returns
 * the new text and where the caret goes: after the space.
 */
export function insertMention(text: string, start: number, login: string): { text: string; caret: number } {
  let end = start + 1;
  while (end < text.length && LOGIN_CHAR.test(text[end]!)) end += 1;
  const rest = text.slice(end);
  const spaced = /^\s/.test(rest);
  const inserted = `@${login}${spaced ? "" : " "}`;
  return { text: text.slice(0, start) + inserted + rest, caret: start + inserted.length + (spaced ? 1 : 0) };
}

/** The query as the server takes it: no `@`, lowercased, or null if it can't start a login. */
export function cleanMentionQuery(q: string): string | null {
  const text = q.trim().replace(/^@/, "").toLowerCase();
  if (text.length > MAX_LOGIN || !/^[a-z0-9-]*$/.test(text) || text.startsWith("-")) return null;
  return text;
}

/**
 * Whether a person matches what was typed: their login starts with it, or
 * a word of their login or name does (as the people search index splits
 * them). Everyone matches an empty query.
 */
export function matchesMention(query: string, login: string, name: string | null): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  if (login.toLowerCase().startsWith(q)) return true;
  const words = `${login.replace(/[-_]+/g, " ")} ${name ?? ""}`.toLowerCase().split(/[^a-z0-9]+/);
  return words.some((w) => w.length > 0 && w.startsWith(q));
}

/** Whether a text tags more people than a post notifies. */
export function tagsTooMany(text: string): boolean {
  return extractMentions(text, MENTIONS_NOTIFIED + 1).length > MENTIONS_NOTIFIED;
}
