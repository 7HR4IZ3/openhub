import { diffLines, rangesOf, splitLines, type LineRange } from "./source";

/*
 * "This code changed" (F29): how lines saved at one commit look at a later
 * one. Pure, so the daily check and its tests share it.
 */

export type CheckStatus = "same" | "changed" | "moved" | "deleted" | "unavailable";

/** At most this many snippets per person are checked each day, newest first. */
export const MAX_CHECKED_PER_PERSON = 500;
/** GitHub calls one daily run may make; the rest wait for the next run, oldest first. */
export const MAX_CHECK_CALLS = 200;
/** How far from the saved lines a moved or edited block is looked for. */
const SEARCH_SLACK = 20;

/** The saved lines as they are now: where they start and end, and their text. */
export type CurrentLines = { startLine: number; endLine: number; code: string };

export type CheckResult = { status: CheckStatus; current: CurrentLines | null };

type Saved = { startLine: number; endLine: number; code: string; ranges?: readonly LineRange[] | null };

/** Every start (1-based) where `block` appears in `lines`, nearest to `near` first. */
function occurrences(lines: string[], block: string[], near: number): number[] {
  const out: number[] = [];
  if (block.length === 0) return out;
  for (let i = 0; i + block.length <= lines.length; i++) {
    let j = 0;
    while (j < block.length && lines[i + j] === block[j]) j++;
    if (j === block.length) out.push(i + 1);
  }
  return out.sort((a, b) => Math.abs(a - near) - Math.abs(b - near));
}

/**
 * Compares saved lines with the file at a newer commit. `text` is null when
 * the file is gone. A single range that appears unchanged elsewhere is
 * "moved"; otherwise the current lines are found by the saved first and last
 * lines when they can be, or else read from the same place.
 */
export function checkLines(saved: Saved, text: string | null): CheckResult {
  if (text === null) return { status: "deleted", current: null };
  const lines = splitLines(text);
  const ranges = rangesOf(saved);

  if (ranges.length > 1) {
    // Several ranges are compared where they were; they aren't searched for.
    const pieces = ranges.map((r) => (r.end <= lines.length ? lines.slice(r.start - 1, r.end).join("\n") : null));
    if (pieces.every((p) => p !== null) && pieces.join("\n") === saved.code) {
      return { status: "same", current: null };
    }
    const end = Math.min(saved.endLine, lines.length);
    return {
      status: "changed",
      current:
        saved.startLine <= end
          ? { startLine: saved.startLine, endLine: end, code: lines.slice(saved.startLine - 1, end).join("\n") }
          : null,
    };
  }

  const block = saved.code.split("\n");
  const at = occurrences(lines, block, saved.startLine);
  if (at.length > 0) {
    const start = at[0]!;
    if (start === saved.startLine) return { status: "same", current: null };
    const current = { startLine: start, endLine: start + block.length - 1, code: saved.code };
    return { status: "moved", current };
  }

  // Edited: the first and last lines usually survive an edit in between.
  const first = block[0]!;
  const last = block[block.length - 1]!;
  const span = block.length * 2 + SEARCH_SLACK;
  for (const s of occurrences(lines, [first], saved.startLine)) {
    if (Math.abs(s - saved.startLine) > span + SEARCH_SLACK) break;
    if (block.length === 1) break;
    for (let e = s + 1; e <= Math.min(lines.length, s + span); e++) {
      if (lines[e - 1] === last) {
        return { status: "changed", current: { startLine: s, endLine: e, code: lines.slice(s - 1, e).join("\n") } };
      }
    }
  }
  const end = Math.min(saved.startLine + block.length - 1, lines.length);
  if (saved.startLine > end) return { status: "changed", current: null };
  return {
    status: "changed",
    current: { startLine: saved.startLine, endLine: end, code: lines.slice(saved.startLine - 1, end).join("\n") },
  };
}

/** Whether a new result is worth a notification: a change, deletion or lost access not already reported. */
export function shouldAlert(
  previous: { status: CheckStatus; current: CurrentLines | null } | null,
  next: CheckResult,
): boolean {
  if (next.status === "same" || next.status === "moved") return false;
  if (previous === null) return true;
  return previous.status !== next.status || (previous.current?.code ?? null) !== (next.current?.code ?? null);
}

/** What a check found, in words, for the library badge and the change page. */
export const CHECK_LABEL: Record<CheckStatus, string> = {
  same: "Unchanged",
  changed: "Changed",
  moved: "Moved",
  deleted: "File deleted",
  unavailable: "No longer available",
};

/** The lines of `current` (by real number) that differ from `saved`, as ranges, to highlight. */
export function changedRanges(saved: string, current: CurrentLines): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let line = current.startLine;
  for (const d of diffLines(saved, current.code)) {
    if (d.kind === "del") continue;
    if (d.kind === "add") {
      const last = out[out.length - 1];
      if (last && last.end === line - 1) last.end = line;
      else out.push({ start: line, end: line });
    }
    line += 1;
  }
  return out;
}
