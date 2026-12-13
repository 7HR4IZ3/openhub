"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { ChevronRightIcon } from "@radix-ui/react-icons";
import { useState } from "react";
import type { PostView } from "@/convex/model";
import { CheckIcon, EmbedIcon, ImageIcon } from "@/components/ui/action-icons";
import { Button } from "@/components/ui/button";
import { MENU_CONTENT, MENU_ITEM } from "@/components/ui/menu";
import { codeImageFilename } from "@/lib/code-image";
import { copyImage } from "@/lib/copy-image";
import { embedCode } from "@/lib/embed-code";
import { formatLineLabel } from "@/lib/source";
import { cn } from "@/lib/utils";

type State = "idle" | "working" | "copied" | "downloaded" | "failed";

/**
 * "Copy as image" in a post's menu (F31): one item, or a submenu with one
 * item per file when the post quotes several. The menu stays open so the
 * item can say it worked.
 */
export function CopyAsImage({ post }: { post: PostView }) {
  if (post.sources.length === 0 || post.removed || post.held) return null;
  if (post.sources.length === 1) {
    const s = post.sources[0]!;
    return (
      <CopyItem url={`/posts/${post._id}/code/0`} filename={codeImageFilename(s.path, s.startLine, s.endLine)}>
        Copy as image
      </CopyItem>
    );
  }
  return (
    <Menu.Sub>
      <Menu.SubTrigger className={MENU_ITEM}>
        <ImageIcon className="size-[15px]" /> Copy as image
        <ChevronRightIcon className="ml-auto text-ink-3" />
      </Menu.SubTrigger>
      <Menu.Portal>
        <Menu.SubContent sideOffset={4} collisionPadding={8} className={MENU_CONTENT}>
          {post.sources.map((s, i) => (
            <CopyItem
              key={i}
              url={`/posts/${post._id}/code/${i}`}
              filename={codeImageFilename(s.path, s.startLine, s.endLine)}
              icon={false}
            >
              <span className="max-w-44 truncate font-mono text-[12px]">{s.path.split("/").pop()}</span>
              <span className="text-[12px] text-ink-3">{formatLineLabel({ start: s.startLine, end: s.endLine })}</span>
            </CopyItem>
          ))}
        </Menu.SubContent>
      </Menu.Portal>
    </Menu.Sub>
  );
}

function CopyItem({
  url,
  filename,
  icon = true,
  children,
}: {
  url: string;
  filename: string;
  icon?: boolean;
  children: React.ReactNode;
}) {
  const [state, setState] = useState<State>("idle");
  const done = state === "copied" || state === "downloaded";
  return (
    <Menu.Item
      onSelect={async (e) => {
        e.preventDefault();
        if (state === "working") return;
        setState("working");
        try {
          setState(await copyImage(url, filename));
        } catch {
          setState("failed");
        }
      }}
      className={cn(MENU_ITEM, done && "text-accent", state === "failed" && "text-danger")}
    >
      {icon && <ImageIcon active={done} className="size-[15px]" />}
      {state === "failed"
        ? "Couldn't draw that code"
        : state === "copied" && icon
          ? "Image copied"
          : state === "downloaded" && icon
            ? "Image saved"
            : children}
      {done && <CheckIcon className="ml-auto size-[15px]" />}
    </Menu.Item>
  );
}

/** The reader's selection toolbar button: copies the selected lines as a picture. */
export function CopyLinesImage({
  owner,
  repo,
  sha,
  path,
  start,
  end,
  className,
}: {
  owner: string;
  repo: string;
  sha: string;
  path: string;
  start: number;
  end: number;
  className?: string;
}) {
  const [state, setState] = useState<State>("idle");
  const done = state === "copied" || state === "downloaded";
  const label =
    state === "failed"
      ? "Couldn't draw these lines"
      : state === "copied"
        ? "Image copied"
        : state === "downloaded"
          ? "Image saved"
          : "Copy as image";
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={label}
      title={label}
      disabled={state === "working"}
      onClick={async () => {
        setState("working");
        const q = new URLSearchParams({ owner, repo, sha, path, start: String(start), end: String(end) });
        try {
          setState(await copyImage(`/api/code-image?${q}`, codeImageFilename(path, start, end)));
          setTimeout(() => setState("idle"), 1600);
        } catch {
          setState("failed");
        }
      }}
      className={cn(
        "size-8",
        done && "text-accent hover:text-accent",
        state === "failed" && "text-danger hover:text-danger",
        className,
      )}
    >
      {done ? <CheckIcon active /> : <ImageIcon />}
    </Button>
  );
}

/** "Copy embed code" in a post's menu (F32): an iframe and script for blogs and docs. */
export function CopyEmbedCode({ post }: { post: PostView }) {
  const [copied, setCopied] = useState(false);
  if (post.removed || post.held) return null;
  return (
    <Menu.Item
      onSelect={async (e) => {
        e.preventDefault();
        await navigator.clipboard.writeText(embedCode(window.location.origin, post._id));
        setCopied(true);
      }}
      className={cn(MENU_ITEM, copied && "text-accent")}
    >
      <EmbedIcon active={copied} className="size-[15px]" /> {copied ? "Embed code copied" : "Copy embed code"}
      {copied && <CheckIcon className="ml-auto size-[15px]" />}
    </Menu.Item>
  );
}
