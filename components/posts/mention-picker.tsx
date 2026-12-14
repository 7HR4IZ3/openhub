"use client";

import { useQuery } from "convex/react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { MentionGroup } from "@/convex/mentions";
import { RoleBadge } from "@/components/posts/role-badge";
import { useViewer } from "@/components/shell/account";
import { Avatar } from "@/components/ui/avatar";
import { insertMention, matchesMention, mentionAt, MENTIONS_NOTIFIED, tagsTooMany } from "@/lib/mentions";
import type { RepoRole } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { autoGrow } from "./composer";

/** What is being written about: the server works out the conversation's people from it. */
export type MentionContext = {
  replyToId?: Id<"posts"> | null;
  quoteOfId?: Id<"posts"> | null;
  collectionId?: Id<"collections"> | null;
};

type Suggestion = {
  login: string;
  name: string | null;
  avatarUrl: string | null;
  group: MentionGroup;
  role: { role: RepoRole; repo: string } | null;
};

const GROUP_LABELS: Record<MentionGroup, string> = {
  thread: "In this conversation",
  following: "Following",
  other: "People",
};

const DEBOUNCE_MS = 150;
const WIDTH = 288;
const MARGIN = 8;

type Place = { left: number; width: number; top: number | null; bottom: number | null };

/**
 * Tagging people (F54) in a textarea: typing `@` lists people, the
 * conversation first, and choosing one writes `@login `. Spread
 * `fieldProps` on the textarea, call `onKeyDown` first in its key handler
 * (it returns true when it used the key), and render `popover` anywhere.
 */
export function useMentionPicker({
  value,
  onChange,
  context = {},
  enabled = true,
}: {
  value: string;
  onChange: (text: string) => void;
  context?: MentionContext;
  /** Off where tags notify nobody, such as a private collection. */
  enabled?: boolean;
}) {
  const { viewer } = useViewer();
  const field = useRef<HTMLTextAreaElement | null>(null);
  const [token, setToken] = useState<{ start: number; query: string } | null>(null);
  const [dismissed, setDismissed] = useState<number | null>(null);
  // The highlighted row, for the `@word` it was chosen in; a new word starts at the top.
  const [highlight, setHighlight] = useState({ key: "", index: 0 });
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const listId = useId();

  useEffect(() => {
    const q = token?.query ?? null;
    const id = setTimeout(() => setQuery(q), q === "" ? 0 : DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [token?.query]);

  const result = useQuery(
    api.mentions.suggest,
    enabled && viewer && token && query !== null
      ? {
          q: query,
          replyToId: context.replyToId ?? null,
          quoteOfId: context.quoteOfId ?? null,
          collectionId: context.collectionId ?? null,
        }
      : "skip",
  );
  // Keeps the last answer while the next loads, narrowed to what is typed now.
  const [kept, setKept] = useState<Suggestion[]>([]);
  if (result !== undefined && result !== kept) setKept(result);
  const items = token ? kept.filter((s) => matchesMention(token.query, s.login, s.name)) : [];
  const open = enabled && token !== null && token.start !== dismissed && items.length > 0;
  const key = token ? `${token.start}:${token.query}` : "";
  const current = highlight.key === key ? Math.min(highlight.index, Math.max(items.length - 1, 0)) : 0;
  const setActive = (index: number) => setHighlight({ key, index });

  const sync = useCallback((el: HTMLTextAreaElement) => {
    field.current = el;
    setHost(el.closest("dialog") ?? document.body);
    const next = el.selectionStart === el.selectionEnd ? mentionAt(el.value, el.selectionStart) : null;
    setToken((prev) => (prev?.start === next?.start && prev?.query === next?.query ? prev : next));
    if (!next) setDismissed(null);
  }, []);

  const measure = useCallback(() => {
    const el = field.current;
    if (!el || !token) return;
    setPlace(placeAt(el, token.start));
  }, [token]);

  useLayoutEffect(() => {
    if (!open) return;
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [open, measure]);

  function pick(s: Suggestion) {
    const el = field.current;
    if (!token || !el) return;
    const next = insertMention(value, token.start, s.login);
    onChange(next.text);
    setToken(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.caret, next.caret);
      autoGrow(el);
    });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!open || e.nativeEvent.isComposing) return false;
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((current + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length);
      return true;
    }
    if ((e.key === "Enter" || e.key === "Tab") && plain && !e.shiftKey) {
      e.preventDefault();
      pick(items[current]!);
      return true;
    }
    if (e.key === "Escape") {
      // Closes the list only, not the dialog or editor around the field.
      e.preventDefault();
      e.stopPropagation();
      setDismissed(token!.start);
      return true;
    }
    return false;
  }

  // A textarea keeps its own textbox role: ARIA allows neither "combobox" nor
  // "aria-expanded" on it. The list is announced through aria-activedescendant.
  const fieldProps = {
    "aria-autocomplete": "list" as const,
    "aria-controls": open ? listId : undefined,
    "aria-activedescendant": open ? `${listId}-${current}` : undefined,
    onSelect: (e: React.SyntheticEvent<HTMLTextAreaElement>) => sync(e.currentTarget),
    onFocus: (e: React.FocusEvent<HTMLTextAreaElement>) => sync(e.currentTarget),
    onBlur: () => setToken(null),
  };

  const popover =
    open && place && host
      ? createPortal(
          <ul
            id={listId}
            role="listbox"
            aria-label="People to tag"
            // Keeps the field focused while choosing with the pointer.
            onMouseDown={(e) => e.preventDefault()}
            style={{
              left: place.left,
              width: place.width,
              top: place.top ?? undefined,
              bottom: place.bottom ?? undefined,
            }}
            className="fixed z-50 max-h-[min(22rem,45dvh)] overflow-y-auto overscroll-contain rounded-xl border border-line bg-bg py-1 shadow-lg"
          >
            {items.map((s, i) => (
              <li key={s.login} role="presentation">
                {(i === 0 || items[i - 1]!.group !== s.group) && (
                  <p aria-hidden className="px-3 pt-2 pb-1 text-[11px] font-medium text-ink-3">
                    {s.group === "thread" && context.collectionId ? "In this collection" : GROUP_LABELS[s.group]}
                  </p>
                )}
                <div
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === current}
                  aria-label={s.name ? `${s.name}, @${s.login}` : `@${s.login}`}
                  onClick={() => pick(s)}
                  onMouseMove={() => i !== current && setActive(i)}
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 px-3 py-1.5",
                    i === current ? "bg-sunken" : "hover:bg-sunken/60",
                  )}
                >
                  <Avatar src={s.avatarUrl} name={s.login} size={28} className="shrink-0" />
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span className="truncate text-[14px] font-semibold">{s.name ?? s.login}</span>
                    {s.role && <RoleBadge role={s.role.role} repo={s.role.repo} />}
                    {s.name && <span className="truncate text-[13px] text-ink-3">@{s.login}</span>}
                  </span>
                </div>
              </li>
            ))}
          </ul>,
          host,
        )
      : null;

  return { fieldProps, onKeyDown, popover };
}

/** A quiet note when a text tags more people than a post notifies. */
export function TagLimitNote({ text, className }: { text: string; className?: string }) {
  if (!tagsTooMany(text)) return null;
  return (
    <p className={cn("text-[12px] text-ink-3", className)}>
      Only the first {MENTIONS_NOTIFIED} people tagged are notified.
    </p>
  );
}

const MIRRORED = [
  "boxSizing",
  "width",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "letterSpacing",
  "lineHeight",
  "textTransform",
  "wordSpacing",
  "tabSize",
] as const;

/** Where the list goes for an `@` at `index`: under its line, or above when there's no room below; field-wide on phones. */
function placeAt(el: HTMLTextAreaElement, index: number): Place {
  const style = getComputedStyle(el);
  const mirror = document.createElement("div");
  for (const key of MIRRORED) mirror.style[key] = style[key];
  Object.assign(mirror.style, {
    position: "absolute",
    visibility: "hidden",
    top: "0",
    left: "-9999px",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
  });
  mirror.textContent = el.value.slice(0, index);
  const mark = document.createElement("span");
  mark.textContent = "@";
  mirror.appendChild(mark);
  document.body.appendChild(mirror);
  const caretTop = mark.offsetTop - el.scrollTop;
  const caretLeft = mark.offsetLeft;
  const lineHeight = parseFloat(style.lineHeight) || mark.offsetHeight;
  mirror.remove();

  const rect = el.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const vh = window.visualViewport?.height ?? window.innerHeight;
  // Inside a transformed dialog, fixed positions are measured from the dialog.
  const host = el.closest("dialog");
  const origin =
    host && getComputedStyle(host).transform !== "none" ? host.getBoundingClientRect() : { left: 0, top: 0 };

  const narrow = vw < 640;
  const width = narrow ? Math.min(rect.width, vw - 2 * MARGIN) : WIDTH;
  const left = narrow
    ? Math.max(MARGIN, rect.left)
    : Math.min(Math.max(MARGIN, rect.left + caretLeft - 12), vw - WIDTH - MARGIN);
  const lineTop = rect.top + caretTop;
  const below = vh - (lineTop + lineHeight);
  const above = lineTop;
  const flip = below < 240 && above > below;
  return {
    left: left - origin.left,
    width,
    top: flip ? null : lineTop + lineHeight + 4 - origin.top,
    bottom: flip ? vh - lineTop + 4 + origin.top : null,
  };
}
