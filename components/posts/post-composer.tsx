"use client";

import { Cross2Icon, EnterFullScreenIcon } from "@radix-ui/react-icons";
import { useAction, useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useViewer } from "@/components/shell/account";
import { AddCodeIcon, ImageIcon, PencilIcon, PollIcon, QuestionIcon } from "@/components/ui/action-icons";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { composeSearch, MAX_POST_SOURCES, type OriginalCode } from "@/lib/source";
import { cn } from "@/lib/utils";
import { autoGrow, errorMessage, MAX_BODY, Remaining } from "./composer";
import { writeDraft } from "./draft";
import { canAddMedia, IMAGE_ACCEPT, ImageFields, imagesReady, useImageUploads } from "./image-fields";
import { anchorLabel, type Anchor } from "./line-comments";
import { newPollDraft, PollFields, pollDraftValid, type PollDraft } from "./poll";
import { CARD_ACTION, SourceCard, type SourceRef } from "./source-card";
import { OriginalCard } from "./original-card";
import { CodeChooser, OriginalField } from "./original-field";
import { TagLimitNote, useMentionPicker } from "./mention-picker";

const TOOL =
  "grid size-9 place-items-center rounded-full text-ink-3 transition-colors hover:bg-accent/10 hover:text-accent disabled:pointer-events-none disabled:opacity-40";

/**
 * The one composer for posts and replies, on Home and under a post: text,
 * plus code (one field: repository, file and lines), images or a video,
 * a poll and a question mark. Threads, changes and scheduling open the
 * Write page with what was typed. Code is shown from the preview the field
 * loaded, but only its coordinates are sent; the server fetches it again.
 */
export function PostComposer({
  replyToId = null,
  replyToLogin = null,
  anchor = null,
  onClearAnchor,
  placeholder,
  autoFocus,
  onPosted,
  className,
}: {
  /** Publish as a reply to this post. */
  replyToId?: Id<"posts"> | null;
  replyToLogin?: string | null;
  /** The lines of the post's code this reply is about. */
  anchor?: Anchor | null;
  onClearAnchor?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
  /** Called with the new post; without it, the composer opens the post. */
  onPosted?: (id: Id<"posts">) => void;
  className?: string;
}) {
  const { viewer } = useViewer();
  const router = useRouter();
  const createText = useMutation(api.posts.createText);
  const reply = useMutation(api.posts.reply);
  const publish = useAction(api.posts.publish);
  const [body, setBody] = useState("");
  const [sources, setSources] = useState<SourceRef[]>([]);
  // Your own code (F30), instead of a repository's.
  const [original, setOriginal] = useState<OriginalCode | null>(null);
  const [editingOriginal, setEditingOriginal] = useState(false);
  const [adding, setAdding] = useState(false);
  const [poll, setPoll] = useState<PollDraft | null>(null);
  const [question, setQuestion] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uploads = useImageUploads(setError);
  const images = uploads.of(0);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const mention = useMentionPicker({ value: body, onChange: setBody, context: { replyToId } });

  const isReply = replyToId !== null;
  // A reply about lines already has its code.
  const canCode = !anchor && !original && sources.length < MAX_POST_SOURCES;
  const canPoll = !isReply;
  const hasContent = body.trim().length > 0;
  const canPost =
    !pending &&
    hasContent &&
    body.length <= MAX_BODY &&
    imagesReady(images) &&
    (!poll || pollDraftValid(poll)) &&
    !adding &&
    !editingOriginal;

  function reset() {
    setBody("");
    setSources([]);
    setOriginal(null);
    setEditingOriginal(false);
    setPoll(null);
    setQuestion(false);
    setAdding(false);
    images.forEach((i) => uploads.remove(i.key));
    if (textRef.current) textRef.current.style.height = "";
  }

  async function submit() {
    if (!canPost) return;
    setPending(true);
    setError(null);
    const media = images.map((i) =>
      i.durationMs !== null ? { storageId: i.storageId!, durationMs: i.durationMs } : { storageId: i.storageId! },
    );
    const pollArg = poll && canPoll ? { options: poll.options, duration: poll.duration } : null;
    try {
      let postId: Id<"posts">;
      if (anchor && replyToId) {
        postId = await reply({ postId: replyToId, body, anchor, images: media });
      } else if (sources.length > 0 || original) {
        postId = await publish({
          original,
          body,
          sources: sources.map(({ owner, repo, commitSha, ref, path, startLine, endLine, ranges }) => ({
            owner,
            repo,
            commitSha,
            ref,
            path,
            startLine,
            endLine,
            ...(ranges && ranges.length > 1 ? { ranges } : {}),
          })),
          replyToId,
          quoteOfId: null,
          question: !isReply && question,
          poll: pollArg,
          diff: null,
          images: media,
        });
      } else if (replyToId) {
        postId = await reply({ postId: replyToId, body, images: media });
      } else {
        postId = await createText({ body, quoteOfId: null, question, poll: pollArg, images: media });
      }
      reset();
      if (onPosted) onPosted(postId);
      else router.push(`/posts/${postId}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  /** Carries the text and code to the Write page, for threads, changes and scheduling. */
  function openInWrite() {
    const pinned = sources.map((s) => ({
      owner: s.owner,
      repo: s.repo,
      sha: s.commitSha,
      ref: s.ref,
      path: s.path,
      start: s.startLine,
      end: s.endLine,
      ranges: s.ranges,
    }));
    const search = composeSearch({ parts: [pinned], replyTo: replyToId, quote: null });
    writeDraft({ bodies: [body], search, context: `${replyToId ?? ""}:`, partSources: [pinned.length] });
    router.push(`/compose${search ? `?${search}` : ""}`);
  }

  return (
    <form
      className={cn("flex gap-3", className)}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {viewer && <Avatar src={viewer.avatarUrl} name={viewer.login} size={40} className="shrink-0" />}
      <div className="min-w-0 flex-1">
        {isReply && replyToLogin && (
          <p className="text-[13px] text-ink-3">
            Replying to <span className="text-accent">@{replyToLogin}</span>
          </p>
        )}
        <label htmlFor={id} className="sr-only">
          {isReply ? "Write a reply" : "Write a post"}
        </label>
        <textarea
          id={id}
          ref={textRef}
          value={body}
          autoFocus={autoFocus}
          {...mention.fieldProps}
          onChange={(e) => {
            setBody(e.target.value);
            autoGrow(e.target);
          }}
          onKeyDown={(e) => {
            if (mention.onKeyDown(e)) return;
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void submit();
            }
          }}
          rows={2}
          placeholder={placeholder ?? (isReply ? "Post your reply" : "What are you reading?")}
          className="block w-full resize-none bg-transparent py-1.5 font-serif text-[19px] leading-relaxed placeholder:text-ink-3 focus:outline-none"
        />
        {mention.popover}
        <TagLimitNote text={body} className="mb-2" />

        {anchor && (
          <p className="mb-2 flex w-fit items-center gap-1 rounded-full border border-line bg-surface py-0.5 pr-0.5 pl-2.5 font-mono text-[12px] text-ink-2">
            <span className="sr-only">About </span>
            {anchor.sourceIndex > 0 ? `#${anchor.sourceIndex + 1} ` : ""}
            {anchorLabel(anchor)}
            <button
              type="button"
              onClick={onClearAnchor}
              aria-label="Reply to the whole post instead"
              className="grid size-6 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink"
            >
              <Cross2Icon />
            </button>
          </p>
        )}

        {sources.map((source, i) => (
          <SourceCard
            key={`${source.path}:${source.startLine}:${i}`}
            source={source}
            className="mb-3"
            collapseAfter={10}
            actions={
              <button
                type="button"
                onClick={() => setSources((list) => list.filter((_, j) => j !== i))}
                aria-label="Remove this code"
                title="Remove"
                className={CARD_ACTION}
              >
                <Cross2Icon />
              </button>
            }
          />
        ))}

        {original &&
          (editingOriginal ? (
            <div className="mb-3">
              <OriginalField
                initial={original}
                onAdd={(o) => {
                  setOriginal(o);
                  setEditingOriginal(false);
                }}
                onCancel={() => setEditingOriginal(false)}
              />
            </div>
          ) : (
            <OriginalCard
              original={original}
              className="mb-3"
              collapseAfter={10}
              actions={
                <>
                  <button
                    type="button"
                    onClick={() => setEditingOriginal(true)}
                    aria-label="Edit your code"
                    title="Edit"
                    className={CARD_ACTION}
                  >
                    <PencilIcon className="size-[15px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOriginal(null)}
                    aria-label="Remove your code"
                    title="Remove"
                    className={CARD_ACTION}
                  >
                    <Cross2Icon />
                  </button>
                </>
              }
            />
          ))}

        {adding && (
          <div className="mb-3">
            <CodeChooser
              own={sources.length === 0}
              onAdd={(source) => {
                setSources((list) => [...list, source]);
                setAdding(false);
                textRef.current?.focus();
              }}
              onAddOriginal={(o) => {
                setOriginal(o);
                setAdding(false);
                textRef.current?.focus();
              }}
              onCancel={() => setAdding(false)}
            />
          </div>
        )}

        <ImageFields images={images} onRemove={uploads.remove} />

        {poll && (
          <PollFields
            poll={poll}
            onChange={setPoll}
            onRemove={(option) => setPoll({ ...poll, options: poll.options.filter((_, j) => j !== option) })}
          />
        )}

        {error && (
          <p role="alert" className="mb-2 text-sm text-danger">
            {error}
          </p>
        )}

        <div className="flex items-center gap-1 border-t border-line pt-2">
          <div className="-ml-2 flex items-center">
            <button
              type="button"
              onClick={() => setAdding((a) => !a)}
              disabled={!canCode && !adding}
              aria-expanded={adding}
              aria-label="Add code"
              title="Add code"
              className={cn(TOOL, adding && "text-accent")}
            >
              <AddCodeIcon active={adding} className="size-[19px]" />
            </button>
            <label
              title="Add images or a video"
              className={cn(
                TOOL,
                "cursor-pointer focus-within:ring-2 focus-within:ring-accent/40",
                !canAddMedia(images) && "pointer-events-none opacity-40",
              )}
            >
              <ImageIcon className="size-[19px]" />
              <input
                type="file"
                accept={IMAGE_ACCEPT}
                multiple
                disabled={!canAddMedia(images)}
                aria-label="Add images or a video"
                className="sr-only"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  if (files.length > 0) void uploads.add(0, files);
                }}
              />
            </label>
            {canPoll && (
              <button
                type="button"
                onClick={() => setPoll((p) => (p ? null : newPollDraft()))}
                aria-pressed={poll !== null}
                aria-label="Add a poll"
                title={poll ? "Remove the poll" : "Add a poll"}
                className={cn(TOOL, poll && "text-accent")}
              >
                <PollIcon active={poll !== null} className="size-[19px]" />
              </button>
            )}
            {!isReply && (
              <button
                type="button"
                onClick={() => setQuestion((q) => !q)}
                aria-pressed={question}
                aria-label="Ask as a question"
                title={question ? "Asking a question" : "Ask as a question"}
                className={cn(TOOL, question && "text-accent")}
              >
                <QuestionIcon active={question} className="size-[19px]" />
              </button>
            )}
            {!anchor && !original && (
              <button
                type="button"
                onClick={openInWrite}
                aria-label="Open in Write, for threads, changes and scheduling"
                title="Open in Write"
                className={TOOL}
              >
                <EnterFullScreenIcon className="size-[17px]" />
              </button>
            )}
          </div>
          <div className="ml-auto flex items-center gap-3">
            <Remaining length={body.length} />
            <Button type="submit" size="sm" disabled={!canPost}>
              {pending ? "Posting…" : isReply ? "Reply" : "Post"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
