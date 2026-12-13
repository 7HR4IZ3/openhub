import type { ReactNode } from "react";

/** A section heading in a feed column: an accent outline glyph, then a short serif title. */
export function SectionTitle({ id, icon, children }: { id?: string; icon: ReactNode; children: ReactNode }) {
  return (
    <h2 id={id} className="flex items-center gap-2 px-4 pt-5 pb-2 font-serif text-[19px] font-semibold tracking-tight">
      <span className="text-accent">{icon}</span>
      {children}
    </h2>
  );
}
