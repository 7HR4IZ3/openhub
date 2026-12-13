import { cn } from "@/lib/utils";

/** Each hue pair as literal classes, so Tailwind sees them. */
const INITIAL_COLORS = [
  "bg-avatar-1 text-avatar-1-ink",
  "bg-avatar-2 text-avatar-2-ink",
  "bg-avatar-3 text-avatar-3-ink",
  "bg-avatar-4 text-avatar-4-ink",
  "bg-avatar-5 text-avatar-5-ink",
  "bg-avatar-6 text-avatar-6-ink",
];

/** The same name always gets the same colour. */
export function initialColor(name: string): string {
  let h = 0;
  for (const c of name.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return INITIAL_COLORS[h % INITIAL_COLORS.length]!;
}

export function Avatar({
  src,
  name,
  size = 40,
  className,
}: {
  src: string | null | undefined;
  name: string;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size };
  if (!src) {
    return (
      <span
        aria-hidden
        style={style}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-full font-semibold uppercase select-none",
          name === "?" ? "bg-sunken text-ink-3" : initialColor(name),
          className,
        )}
      >
        <span style={{ fontSize: Math.max(10, Math.round(size * 0.4)) }}>{name.slice(0, 1)}</span>
      </span>
    );
  }
  const sized = src.includes("avatars.githubusercontent.com")
    ? `${src}${src.includes("?") ? "&" : "?"}s=${size * 2}`
    : src;
  return (
    // Avatars are tiny and already sized by GitHub's CDN.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={sized}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className={cn("shrink-0 rounded-full bg-sunken object-cover", className)}
      style={style}
    />
  );
}
