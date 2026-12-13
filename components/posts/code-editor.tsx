"use client";

import { ResetIcon } from "@radix-ui/react-icons";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PencilIcon } from "@/components/ui/action-icons";
import { indent, indentUnit, lineAt, newline, outdent, type TextEdit } from "@/lib/code-edit";
import { cn } from "@/lib/utils";
import { highlightToHtml } from "./highlight-client";

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Each source line's coloured HTML, from a Shiki result for that text. */
function linesOf(code: string, html: string): Map<string, string> {
  const map = new Map<string, string>();
  const doc = new DOMParser().parseFromString(html, "text/html");
  const rendered = doc.querySelectorAll(".line");
  code.split("\n").forEach((line, i) => {
    const el = rendered[i];
    if (el && !map.has(line)) map.set(line, el.innerHTML);
  });
  return map;
}

/**
 * Write's editor for a suggested change: the lines in Geist Mono with real
 * line numbers from the excerpt's first line, syntax colour, the caret's
 * line marked, Tab and Shift+Tab to indent, and Enter keeping indentation.
 *
 * A transparent textarea lies over the coloured lines, so typing, selection,
 * undo and the phone keyboard are the browser's own. Colour comes from the
 * server like every excerpt's; lines it hasn't seen yet show plain until it
 * answers, so the text under the caret never lags.
 */
export function CodeEditor({
  value,
  original,
  language,
  startLine,
  path,
  onChange,
  label,
}: {
  value: string;
  /** The repository's lines, for Reset; null for your own code (F30), which has nothing to reset to. */
  original: string | null;
  language: string;
  startLine: number;
  path: string | null;
  onChange: (text: string) => void;
  /** The header's text, instead of "Your version of <file> · L1–9". */
  label?: string;
}) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const unit = useMemo(() => indentUnit(original ?? value), [original, value]);
  const [colour, setColour] = useState<Map<string, string>>(() => new Map());
  const [caretLine, setCaretLine] = useState<number | null>(null);
  // A selection to restore once React has written an edit that execCommand couldn't.
  const pendingSelection = useRef<[number, number] | null>(null);

  // Ask for colour a moment after typing stops.
  useEffect(() => {
    let live = true;
    const timer = setTimeout(
      () => {
        highlightToHtml(value, language)
          .then((html) => {
            if (!live) return;
            const fresh = linesOf(value, html);
            setColour((old) => {
              // Keep earlier lines too: undo brings them back.
              if (old.size > 2000) return fresh;
              const merged = new Map(old);
              fresh.forEach((v, k) => merged.set(k, v));
              return merged;
            });
          })
          .catch(() => {});
      },
      colour.size === 0 ? 0 : 300,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [value, language]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const sel = pendingSelection.current;
    const el = area.current;
    if (!sel || !el) return;
    pendingSelection.current = null;
    el.setSelectionRange(sel[0], sel[1]);
  }, [value]);

  const lines = value.split("\n");
  const last = startLine + lines.length - 1;
  const html = lines
    .map((l, i) => `<span class="line"${i === caretLine ? " data-caret" : ""}>${colour.get(l) ?? escapeHtml(l)}</span>`)
    .join("");
  const changed = value !== original;

  /** Applies an edit through the browser, so Undo takes it back; falls back to setting the value. */
  function apply(el: HTMLTextAreaElement, edit: TextEdit) {
    const old = el.value;
    let a = 0;
    while (a < old.length && a < edit.text.length && old[a] === edit.text[a]) a++;
    let b = 0;
    while (
      b < old.length - a &&
      b < edit.text.length - a &&
      old[old.length - 1 - b] === edit.text[edit.text.length - 1 - b]
    )
      b++;
    el.setSelectionRange(a, old.length - b);
    const inserted = edit.text.slice(a, edit.text.length - b);
    const ok =
      inserted.length > 0 ? document.execCommand("insertText", false, inserted) : document.execCommand("delete");
    if (ok && el.value === edit.text) {
      el.setSelectionRange(edit.selectionStart, edit.selectionEnd);
    } else {
      pendingSelection.current = [edit.selectionStart, edit.selectionEnd];
      onChange(edit.text);
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    const { selectionStart: s, selectionEnd: t, value: text } = el;
    if (e.key === "Tab" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      apply(el, e.shiftKey ? outdent(text, s, t, unit) : indent(text, s, t, unit));
    } else if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      apply(el, newline(text, s, t, unit));
    } else if (e.key === "Escape") {
      // Lets Tab leave the editor again.
      el.blur();
    }
  }

  const trackCaret = (el: HTMLTextAreaElement) =>
    setCaretLine(el.selectionStart === el.selectionEnd ? lineAt(el.value, el.selectionStart) : null);

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-line bg-surface focus-within:border-accent">
      <div className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-[12px] text-ink-3">
        <PencilIcon className="size-[13px] shrink-0" />
        <label htmlFor={id} className="min-w-0 flex-1 truncate">
          {label !== undefined ? (
            <span className="font-medium text-ink-2">{label}</span>
          ) : (
            <>
              <span className="font-medium text-ink-2">Your version</span>
              {path && <span className="max-sm:hidden"> of {path.split("/").pop()}</span>}
              <span className="font-mono">
                {" "}
                · L{startLine}–{last}
              </span>
            </>
          )}
        </label>
        <span className="shrink-0 max-sm:hidden">Esc, then Tab, to leave</span>
        {original !== null && (
          <button
            type="button"
            disabled={!changed}
            onClick={() => {
              const el = area.current;
              if (el) {
                el.focus();
                apply(el, { text: original, selectionStart: 0, selectionEnd: 0 });
              } else onChange(original);
            }}
            title="Back to the repository's lines"
            aria-label="Reset to the repository's lines"
            className="-my-1 -mr-1.5 grid size-7 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:bg-sunken hover:text-ink disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <ResetIcon className="size-[13px]" />
          </button>
        )}
      </div>
      <div className="code-editor flex">
        {/* Numbers stay put while long lines scroll sideways. */}
        <div
          aria-hidden
          className="shrink-0 border-r border-line py-2 pr-3 pl-3 text-right text-ink-3 select-none max-sm:pr-2 max-sm:pl-2"
          style={{ minWidth: `calc(${String(last).length}ch + 1.25rem)` }}
        >
          {lines.map((_, i) => (
            <div key={i} className={cn(i === caretLine && "text-ink")}>
              {startLine + i}
            </div>
          ))}
        </div>
        <div className="min-w-0 flex-1 overflow-x-auto">
          <div className="relative inline-block min-w-full">
            <pre
              aria-hidden
              className="shiki py-2 pr-6 pl-3"
              style={{ minHeight: `calc(${lines.length} * var(--editor-lh) + 1rem)` }}
            >
              <code dangerouslySetInnerHTML={{ __html: html }} />
            </pre>
            <textarea
              id={id}
              ref={area}
              value={value}
              onChange={(e) => {
                onChange(e.target.value);
                trackCaret(e.target);
              }}
              onKeyDown={onKeyDown}
              onSelect={(e) => trackCaret(e.currentTarget)}
              onBlur={() => setCaretLine(null)}
              wrap="off"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              aria-label={label ?? `Your version of lines ${startLine}–${last}`}
              className="absolute inset-0 size-full resize-none overflow-hidden bg-transparent py-2 pr-6 pl-3 focus:outline-none"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
