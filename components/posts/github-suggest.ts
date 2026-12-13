"use client";

import { useEffect, useState } from "react";
import type { Suggestion } from "@/components/ui/suggest-input";
import { parseGitHubRepoInput, rankRefs, type RefName } from "@/lib/source";

/*
 * Suggestions for Write's Compare form and file picker, from OpenHub's own
 * routes (which call GitHub on the server, for public repositories only).
 * Answers are kept for the tab, so typing back and forth costs nothing.
 */

type RepoHit = { owner: string; name: string; description: string | null; stars: number };
export type Refs = { defaultBranch: string; refs: RefName[] };

const repoCache = new Map<string, Promise<RepoHit[]>>();
const refsCache = new Map<string, Promise<Refs | null>>();

function searchRepos(q: string): Promise<RepoHit[]> {
  const key = q.toLowerCase();
  let hit = repoCache.get(key);
  if (!hit) {
    hit = fetch(`/api/repo-search?q=${encodeURIComponent(q)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ repos: RepoHit[] }>) : { repos: [] }))
      .then((d) => d.repos)
      .catch(() => []);
    // A failure isn't kept, so the next keystroke can try again.
    hit.then((repos) => repos.length === 0 && repoCache.delete(key));
    repoCache.set(key, hit);
  }
  return hit;
}

/** A public repository's default branch, branches and tags, kept for the tab. */
export function loadRefs(owner: string, repo: string): Promise<Refs | null> {
  const key = `${owner}/${repo}`.toLowerCase();
  let hit = refsCache.get(key);
  if (!hit) {
    hit = fetch(`/api/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/refs`)
      .then((r) => (r.ok ? (r.json() as Promise<{ defaultBranch: string; branches: string[]; tags: string[] }>) : null))
      .then((d) =>
        d
          ? {
              defaultBranch: d.defaultBranch,
              refs: [
                ...d.branches.map((name) => ({ name, tag: false })),
                ...d.tags.map((name) => ({ name, tag: true })),
              ],
            }
          : null,
      )
      .catch(() => null);
    hit.then((refs) => refs === null && refsCache.delete(key));
    refsCache.set(key, hit);
  }
  return hit;
}

/** `value`, once it has stopped changing for `ms`. */
export function useDebounced<T>(value: T, ms = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** Whether a typed repository is worth searching for: a name of 2+ characters, or `owner/`. */
function searchable(typed: string): boolean {
  const t = typed.trim();
  return t.includes("/") ? /^[\w.-]+\//.test(t) : t.length >= 2;
}

/**
 * Repositories for a typed `name` or `owner/name`: those the post already
 * quotes first, then GitHub's most starred matches.
 */
export function useRepoSuggestions(
  typed: string,
  known: { owner: string; repo: string }[] = [],
): { suggestions: Suggestion[]; loading: boolean } {
  const q = useDebounced(typed.trim(), 250);
  const [result, setResult] = useState<{ q: string; repos: RepoHit[] } | null>(null);
  useEffect(() => {
    if (!searchable(q)) return;
    let live = true;
    searchRepos(q).then((repos) => live && setResult({ q, repos }));
    return () => {
      live = false;
    };
  }, [q]);

  const t = typed.trim().toLowerCase();
  const seen = new Set<string>();
  const suggestions: Suggestion[] = [];
  for (const k of known) {
    const full = `${k.owner}/${k.repo}`;
    if (seen.has(full.toLowerCase()) || (t && !full.toLowerCase().includes(t))) continue;
    seen.add(full.toLowerCase());
    suggestions.push({ value: full, hint: "in this post" });
  }
  const remote = result && result.q === q && searchable(q) ? result.repos : [];
  for (const r of remote) {
    const full = `${r.owner}/${r.name}`;
    if (seen.has(full.toLowerCase())) continue;
    seen.add(full.toLowerCase());
    suggestions.push({ value: full, hint: `★ ${formatStars(r.stars)}`, detail: r.description });
  }
  const loading = searchable(typed) && (q !== typed.trim() || result?.q !== q);
  return { suggestions: suggestions.slice(0, 8), loading };
}

/**
 * A repository's branches and tags matching what was typed, the default
 * branch first. `prefix` is put back in front of each (a fork's `owner:`).
 */
export function useRefSuggestions(
  repoInput: string,
  typed: string,
  prefix = "",
): { suggestions: Suggestion[]; loading: boolean; defaultBranch: string | null } {
  const parsed = parseGitHubRepoInput(useDebounced(repoInput, 300));
  const key = parsed ? `${parsed.owner}/${parsed.repo}` : null;
  const [result, setResult] = useState<{ key: string; refs: Refs | null } | null>(null);
  useEffect(() => {
    if (!parsed) return;
    let live = true;
    const k = `${parsed.owner}/${parsed.repo}`;
    loadRefs(parsed.owner, parsed.repo).then((refs) => live && setResult({ key: k, refs }));
    return () => {
      live = false;
    };
  }, [parsed?.owner, parsed?.repo]); // eslint-disable-line react-hooks/exhaustive-deps

  const refs = key !== null && result?.key === key ? result.refs : null;
  const suggestions = refs
    ? rankRefs(refs.refs, typed, refs.defaultBranch).map((r) => ({
        value: `${prefix}${r.name}`,
        label: r.name,
        hint: r.tag ? "tag" : r.name === refs.defaultBranch ? "default" : undefined,
      }))
    : [];
  return { suggestions, loading: key !== null && result?.key !== key, defaultBranch: refs?.defaultBranch ?? null };
}

function formatStars(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n);
}
