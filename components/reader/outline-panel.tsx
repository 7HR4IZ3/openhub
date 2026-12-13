"use client";

import { Cross2Icon } from "@radix-ui/react-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { OutlineIcon } from "@/components/ui/action-icons";
import type { OutlineSymbol, SymbolKind } from "@/lib/outline";
import { cn } from "@/lib/utils";

/** Short tags, in the colours of the code they stand for. */
const KIND: Record<SymbolKind, { tag: string; className: string }> = {
  function: { tag: "fn", className: "text-accent" },
  method: { tag: "fn", className: "text-accent" },
  class: { tag: "class", className: "text-til" },
  interface: { tag: "iface", className: "text-til" },
  type: { tag: "type", className: "text-til" },
  enum: { tag: "enum", className: "text-til" },
  struct: { tag: "struct", className: "text-til" },
  trait: { tag: "trait", className: "text-til" },
  impl: { tag: "impl", className: "text-ink-3" },
  module: { tag: "mod", className: "text-ink-3" },
  const: { tag: "const", className: "text-ink-3" },
};

/**
 * The open file's functions and types (F43): a side panel from md up, a
 * bottom sheet on phones. Choosing one selects its line in the file.
 */
export function OutlinePanel({
  symbols,
  open,
  current,
  onClose,
  onPick,
}: {
  symbols: OutlineSymbol[];
  open: boolean;
  /** The selected line, to mark the symbol it falls under. */
  current: number | null;
  onClose: () => void;
  onPick: (line: number) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? symbols.filter((s) => s.name.toLowerCase().includes(needle)) : symbols;
  }, [q, symbols]);
  // The last symbol starting at or above the selected line.
  const here = current === null ? null : ([...symbols].reverse().find((s) => s.line <= current)?.line ?? null);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-label="Outline"
      className={cn(
        "max-h-none max-w-none overflow-hidden border-line bg-surface p-0 text-ink backdrop:bg-black/40",
        "mx-0 mt-auto mb-0 h-[min(85dvh,720px)] w-full rounded-t-2xl border-t",
        "md:mt-0 md:mr-0 md:ml-auto md:h-dvh md:w-[360px] md:rounded-none md:border-t-0 md:border-l",
      )}
    >
      <div className="flex h-full flex-col">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line pr-2 pl-4">
          <OutlineIcon className="size-[18px] text-ink-3" />
          <h2 className="text-[15px] font-semibold">Outline</h2>
          <span className="text-[13px] text-ink-3 tabular-nums">{symbols.length}</span>
          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded-full p-2 text-ink-3 hover:bg-sunken hover:text-ink"
            aria-label="Close"
          >
            <Cross2Icon />
          </button>
        </div>
        <div className="border-b border-line p-2">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter"
            aria-label="Filter the outline"
            className="h-9 w-full rounded-lg border border-line bg-bg px-3 text-[14px] outline-none placeholder:text-ink-3 focus:border-accent"
          />
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1 pb-[env(safe-area-inset-bottom)]">
          {shown.length === 0 && <li className="px-4 py-10 text-center text-sm text-ink-3">No matches.</li>}
          {shown.map((s) => (
            <li key={s.line}>
              <button
                type="button"
                onClick={() => onPick(s.line)}
                aria-current={s.line === here ? "location" : undefined}
                className={cn(
                  "flex w-full items-center gap-2 py-1.5 pr-3 text-left font-mono text-[13px] hover:bg-sunken",
                  s.line === here && "bg-accent-soft",
                )}
                style={{ paddingLeft: `${16 + (q ? 0 : s.depth) * 16}px` }}
              >
                <span className={cn("w-10 shrink-0 text-[11px]", KIND[s.kind].className)}>{KIND[s.kind].tag}</span>
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
                <span className="shrink-0 text-[11px] text-ink-3 tabular-nums">{s.line}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
