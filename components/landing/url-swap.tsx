"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { describeSwap, morphFrame, splitGitHubLink } from "@/lib/landing";
import { swapTarget } from "@/lib/source";

const SAMPLE = "https://github.com/ana/tempo/blob/main/src/parse.ts#L14-L18";
const noop = () => () => {};

/**
 * The URL swap (F52), shown rather than told: in the sample link the host
 * scrambles from `github.com` into this site's host and back, in a loop
 * while it's on screen. Below it, paste any GitHub link to see where the
 * swap would take it. Nothing leaves the browser: `swapTarget` is pure.
 */
export function UrlSwap() {
  const host = useSyncExternalStore(
    noop,
    () => window.location.host,
    () => "openhub",
  );
  const [shown, setShown] = useState("github.com");
  const [swapped, setSwapped] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // A still frame: the swapped link, so the point still lands.
      const id = requestAnimationFrame(() => {
        setShown(host);
        setSwapped(true);
      });
      return () => cancelAnimationFrame(id);
    }
    let frame = 0;
    let timer = 0;
    let visible = false;
    let toHost = true;
    const morph = (from: string, to: string, done: () => void) => {
      const start = performance.now();
      const step = (now: number) => {
        const t = (now - start) / 900;
        setShown(morphFrame(from, to, t, Math.floor(now / 55)));
        if (t < 1) frame = requestAnimationFrame(step);
        else done();
      };
      frame = requestAnimationFrame(step);
    };
    const cycle = () => {
      if (!visible) return;
      const [from, to] = toHost ? ["github.com", host] : [host, "github.com"];
      morph(from, to, () => {
        setSwapped(toHost);
        toHost = !toHost;
        timer = window.setTimeout(cycle, toHost ? 1600 : 3200);
      });
    };
    const seen = new IntersectionObserver(([entry]) => {
      const was = visible;
      visible = entry?.isIntersecting ?? false;
      if (visible && !was) timer = window.setTimeout(cycle, 700);
      if (!visible) {
        window.clearTimeout(timer);
        cancelAnimationFrame(frame);
      }
    });
    seen.observe(el);
    return () => {
      seen.disconnect();
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [host]);

  const parts = splitGitHubLink(SAMPLE)!;
  return (
    <div className="wl-swap" ref={box}>
      <div className="wl-swap-bar" data-swapped={swapped ? "" : undefined}>
        <span className="wl-swap-dots" aria-hidden>
          <i />
          <i />
          <i />
        </span>
        <p className="wl-swap-url">
          <span className="sr-only">{`${parts.before}${host}${parts.rest}`}</span>
          <span className="wl-swap-scheme" aria-hidden>
            {parts.before}
          </span>
          <span className="wl-swap-host" aria-hidden>
            {shown}
          </span>
          <span className="wl-swap-path" aria-hidden>
            {/* Break long paths after a slash, never inside a name. */}
            {parts.rest.split("/").map((seg, i) => (
              <span key={i}>
                {i > 0 && "/"}
                {seg}
                <wbr />
              </span>
            ))}
          </span>
        </p>
      </div>
      <TryIt host={host} />
    </div>
  );
}

function TryIt({ host }: { host: string }) {
  const [value, setValue] = useState("");
  const link = splitGitHubLink(value);
  const path = link ? (link.rest.split(/[?#]/)[0] ?? "") : null;
  const target = path ? swapTarget(path) : null;
  const hash = link?.rest.includes("#") ? `#${link.rest.split("#")[1]}` : "";
  return (
    <div className="wl-try">
      <label htmlFor="wl-try" className="wl-kicker">
        Try one of yours
      </label>
      <input
        id="wl-try"
        type="url"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        placeholder="Paste a github.com link"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="wl-try-field"
      />
      <p className="wl-try-out" aria-live="polite">
        {!value.trim() ? (
          <span className="text-ink-3">Files, folders, branches, commits, comparisons and owners all work.</span>
        ) : !link ? (
          <span className="text-ink-3">That isn&apos;t a github.com link yet.</span>
        ) : target ? (
          <>
            <span className="text-ink-2">{describeSwap(target)}:</span>{" "}
            <a href={`${link.rest.split("#")[0]}${hash}`} className="wl-try-link">
              {host}
              {link.rest}
            </a>
          </>
        ) : (
          <span className="text-ink-3">{describeSwap(null)}.</span>
        )}
      </p>
    </div>
  );
}
