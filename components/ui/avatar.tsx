import { cn } from "@/lib/utils";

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
          "inline-flex shrink-0 items-center justify-center rounded-full bg-sunken text-xs font-semibold text-ink-2 uppercase",
          className,
        )}
      >
        {name.slice(0, 1)}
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
