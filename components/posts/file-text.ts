"use client";

import type { CodeInput } from "@/lib/source";

/** A public file's text at a commit, from `/api/repos/<o>/<r>/file` (display only; posts are fetched again). */
export type FileText = {
  owner: string;
  repo: string;
  commitSha: string;
  ref: string | null;
  path: string;
  language: string;
  license: string | null;
  lineCount: number;
  text: string;
};

// Files already loaded in this tab, by `owner/repo@ref/path`.
const files = new Map<string, Promise<FileText>>();

/** Loads a file once per tab: for the code field, and for the lines between an excerpt's ranges. */
export function loadFile(c: Pick<CodeInput, "owner" | "repo" | "ref"> & { path: string }): Promise<FileText> {
  const key = `${c.owner}/${c.repo}@${c.ref ?? ""}/${c.path}`.toLowerCase();
  let p = files.get(key);
  if (!p) {
    const q = new URLSearchParams({ path: c.path, ...(c.ref ? { ref: c.ref } : {}) });
    p = fetch(`/api/repos/${c.owner}/${c.repo}/file?${q}`).then(async (res) => {
      const body = (await res.json()) as FileText & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Couldn't load that file.");
      return body;
    });
    p.catch(() => files.delete(key));
    files.set(key, p);
  }
  return p;
}
