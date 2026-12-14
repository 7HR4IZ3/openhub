"use client";

import { Cross2Icon, PlusIcon, ResetIcon } from "@radix-ui/react-icons";
import { useAction, useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { QuotedPost as QuotedPostView } from "@/convex/model";
import { useViewer } from "@/components/shell/account";
import {
  AddCodeIcon,
  ChangeIcon,
  ClockIcon,
  EyeIcon,
  ImageIcon,
  PencilIcon,
  PollIcon,
  QuestionIcon,
  FindFileIcon,
} from "@/components/ui/action-icons";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  composeSearch,
  githubBlobUrl,
  MAX_COMPOSE_PARTS,
  MAX_POLL_OPTIONS,
  MAX_POST_SOURCES,
  MAX_SCHEDULE_MS,
  MIN_SCHEDULE_MS,
  readerBlobUrl,
  sourceParamFrom,
  type LineRange,
  type OriginalCode,
  type SourceParam,
} from "@/lib/source";
import { cn } from "@/lib/utils";
import { autoGrow, errorMessage, MAX_BODY, Remaining } from "./composer";
import { clearDraft, readDraft, writeDraft } from "./draft";
import { newPollDraft, PollFields, PollPreview, pollDraftValid, type PollCode, type PollDraft } from "./poll";
import { PostBody } from "./post-body";
import { QuotedPost } from "./quoted-post";
import { DiffCard, type DiffView } from "./diff-card";
import { ChangeField } from "./change-field";
import { canAddMedia, IMAGE_ACCEPT, ImageFields, imagesReady, useImageUploads, type DraftImage } from "./image-fields";
import { PostImages } from "./post-images";
import { FilePicker, type PickerRepo } from "./file-picker";
import { CodeEditor } from "./code-editor";
import { CodeField } from "./code-field";
import { CodeChooser, OriginalField } from "./original-field";
import { OriginalCard } from "./original-card";
import { CARD_ACTION, SourceCard, SourceTabs, type SourceRef } from "./source-card";
import { TagLimitNote, useMentionPicker, type MentionContext } from "./mention-picker";

/** A part's change, shown from the page's preview; the server fetches it again. */
export type PartDiff = { view: DiffView; change: string; file: string; section?: LineRange | null };

/** What Write's address holds, for moving to a new set of code. */
type Nav = {
  pinned?: SourceParam[][];
  options?: (SourceParam | null)[][];
  diffs?: (PartDiff | null)[];
  bodies?: string[];
  proposals?: Record<string, string>;
  polls?: (PollDraft | null)[];
  originals?: (OriginalCode | null)[];
};

/**
 * The Write page: a post, or a thread of several. Each part is a post of
 * its own, with its text and any of code, a change, images or a video, or
 * a poll (whose options can quote code); publishing a thread stitches them
 * together. Code and changes are shown from previews the page fetched, but
 * only their coordinates are sent: the server fetches them again when
 * publishing. The text and polls are kept in the tab while code is added
 * (`draft.ts`).
 */
export function WriteForm({
  parts,
  pinned,
  options = [],
  pinnedOptions = [],
  diffs = [],
  replyToId,
  quoted,
  suggest = null,
}: {
  /** Each part's change, or null. */
  diffs?: (PartDiff | null)[];
  /** Open the editor for one excerpt (`part:index`), from the reader's pencil or the Edit form. */
  suggest?: string | null;
  /** Each part's code previews. */
  parts: SourceRef[][];
  /** The same code as coordinates, pinned to commits. */
  pinned: SourceParam[][];
  /** Each part's poll options' code previews, or null, in option order. */
  options?: (SourceRef | null)[][];
  /** The same as coordinates. */
  pinnedOptions?: (SourceParam | null)[][];
  replyToId: Id<"posts"> | null;
  quoted: Extract<QuotedPostView, { available: true }> | null;
}) {
  const { viewer } = useViewer();
  const router = useRouter();
  const createText = useMutation(api.posts.createText);
  const reply = useMutation(api.posts.reply);
  const publish = useAction(api.posts.publish);
  const publishThread = useAction(api.posts.publishThread);
  const saveDraft = useMutation(api.drafts.save);
  const removeDraft = useMutation(api.drafts.remove);
  const schedulePost = useMutation(api.scheduledPosts.create);
  // The same draft on the server, once saved there.
  const draftId = useRef<Id<"drafts"> | null>(null);
  const quoteOfId = quoted?._id ?? null;
  const context = `${replyToId ?? ""}:${quoteOfId ?? ""}`;
  // How many parts the address has something for.
  const urlParts = Math.max(parts.length, diffs.length, pinnedOptions.length, 1);

  const [bodies, setBodies] = useState<string[]>(() => Array.from({ length: urlParts }, () => ""));
  const [adding, setAdding] = useState<number | null>(null);
  const [finding, setFinding] = useState(false);
  const [changing, setChanging] = useState<number | null>(null);
  const [question, setQuestion] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  // Code pinned to a part's options means it has a poll, even before its draft is restored.
  const [polls, setPolls] = useState<(PollDraft | null)[]>(() =>
    pinnedOptions.map((o) => (o.some(Boolean) ? withOptions(newPollDraft(), o.length) : null)),
  );
  const optionCode = (part: number) => (pinnedOptions[part] ?? []).filter(Boolean).length;
  // Each part's own code, not from a repository, and the part whose code is being edited.
  const [originals, setOriginals] = useState<(OriginalCode | null)[]>([]);
  const [editingOriginal, setEditingOriginal] = useState<number | null>(null);
  // Suggested changes, by `part:index` of the excerpt they replace.
  const [proposals, setProposals] = useState<Record<string, string>>((): Record<string, string> => {
    const [p, j] = (suggest ?? "").split(":").map(Number);
    const source = suggest ? parts[p!]?.[j!] : undefined;
    return source ? { [suggest!]: source.code } : {};
  });
  const [schedule, setSchedule] = useState<{ value: string; min: string; max: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uploads = useImageUploads(setError);
  const formId = useId();

  const searchFor = (n: Nav = {}) =>
    composeSearch({
      parts: n.pinned ?? pinned,
      options: n.options ?? pinnedOptions,
      changes: (n.diffs ?? diffs).map((d) =>
        d ? { change: d.change, file: d.file, section: d.section ?? null } : null,
      ),
      replyTo: replyToId,
      quote: quoteOfId,
    });
  const search = searchFor();

  // Bring back the text and polls typed before code was added. Storage is
  // only readable after hydration, so they arrive in an effect.
  useEffect(() => {
    const saved = readDraft();
    if (!saved || saved.context !== context) return;
    if (saved.draftId) draftId.current = saved.draftId as Id<"drafts">;
    if (saved.polls?.some(Boolean)) {
      const kept = saved.polls;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPolls((current) =>
        Array.from({ length: Math.max(current.length, kept.length) }, (_, i) => {
          const now = current[i] ?? null;
          if (now && now.options.some((o) => o.trim())) return now;
          const was = kept[i] ?? null;
          return was ? withOptions(was, now?.options.length ?? 0) : now;
        }),
      );
    }
    if (saved.originals?.some(Boolean)) {
      const kept = saved.originals;
      setOriginals((current) => (current.some(Boolean) ? current : kept));
    }
    if (saved.proposals && Object.keys(saved.proposals).length > 0) {
      const kept = saved.proposals;
      setProposals((current) => ({ ...kept, ...current }));
    }
    setBodies((current) => {
      if (current.some((b) => b.length > 0)) return current;
      const length = Math.min(Math.max(saved.bodies.length, urlParts), MAX_COMPOSE_PARTS);
      return Array.from({ length }, (_, i) => saved.bodies[i] ?? "");
    });
  }, [context, urlParts]);

  useEffect(() => {
    writeDraft({
      bodies,
      search,
      context,
      partSources: bodies.map((_, i) => pinned[i]?.length ?? 0),
      draftId: draftId.current ?? undefined,
      proposals,
      polls,
      originals,
    });
  }, [bodies, search, context, pinned, proposals, polls, originals]);

  // Save the draft to the server a second after typing stops.
  const signedIn = viewer !== null;
  useEffect(() => {
    if (!signedIn || pending || bodies.every((b) => b.trim() === "")) return;
    const timer = setTimeout(() => {
      saveDraft({ draftId: draftId.current, bodies, search, context })
        .then((id) => {
          draftId.current = id;
          const saved = readDraft();
          if (saved) writeDraft({ ...saved, draftId: id });
        })
        .catch(() => {
          // The tab copy still has it.
        });
    }, 1000);
    return () => clearTimeout(timer);
  }, [signedIn, pending, bodies, search, context, saveDraft]);

  /** Moves to a new set of code, changes or option code, keeping the text and polls. */
  function go(n: Nav = {}, extra = "") {
    const s = searchFor(n);
    const nextBodies = n.bodies ?? bodies;
    const nextPinned = n.pinned ?? pinned;
    writeDraft({
      bodies: nextBodies,
      search: s,
      context,
      partSources: nextBodies.map((_, i) => nextPinned[i]?.length ?? 0),
      draftId: draftId.current ?? undefined,
      proposals: n.proposals ?? proposals,
      polls: n.polls ?? polls,
      originals: n.originals ?? originals,
    });
    router.replace(`/compose?${s}${s && extra ? "&" : ""}${extra}`, { scroll: false });
  }

  /** Sends a link or comparison to the page, for one part (and option). */
  const goWith = (part: number, fields: Record<string, string>) =>
    go({}, new URLSearchParams({ ...fields, part: String(part) }).toString());

  function removeSource(part: number, index: number) {
    // The part's later excerpts move up a place, and their suggestions with them.
    const next = rekey(proposals, (p, j) => (p !== part ? [p, j] : j === index ? null : [p, j > index ? j - 1 : j]));
    setProposals(next);
    go({ pinned: pinned.map((p, i) => (i === part ? p.filter((_, j) => j !== index) : p)), proposals: next });
  }

  function removePart(part: number) {
    const without = <T,>(list: T[]) => list.filter((_, i) => i !== part);
    const nextBodies = without(bodies);
    const nextProposals = rekey(proposals, (p, j) => (p === part ? null : [p > part ? p - 1 : p, j]));
    const nextPolls = without(polls);
    const nextOriginals = without(originals);
    setProposals(nextProposals);
    setPolls(nextPolls);
    setOriginals(nextOriginals);
    setEditingOriginal(null);
    uploads.removePart(part);
    // Later parts' code, option code and changes move up a place, so the page must reload them.
    const inAddress = (i: number) => (pinned[i]?.length ?? 0) > 0 || optionCode(i) > 0 || !!diffs[i];
    if (Array.from({ length: urlParts }, (_, i) => i).some((i) => i >= part && inAddress(i))) {
      go({
        pinned: without(pinned),
        options: without(pinnedOptions),
        diffs: without(diffs),
        bodies: nextBodies,
        proposals: nextProposals,
        polls: nextPolls,
        originals: nextOriginals,
      });
    }
    setBodies(nextBodies);
    setAdding(null);
    setChanging(null);
  }

  /** Removes a part's poll, and any code its options quote. */
  function dropPoll(part: number) {
    const next = setAt(polls, part, null);
    setPolls(next);
    if (optionCode(part) > 0) go({ options: setAt(pinnedOptions, part, []), polls: next });
  }

  /** Removes one of a part's options; later options' code moves up with them. */
  function removeOption(part: number, index: number) {
    const poll = polls[part];
    if (!poll) return;
    const nextPolls = setAt(polls, part, { ...poll, options: poll.options.filter((_, j) => j !== index) });
    setPolls(nextPolls);
    const code = pinnedOptions[part] ?? [];
    if (code.length > index) {
      go({
        options: setAt(
          pinnedOptions,
          part,
          code.filter((_, j) => j !== index),
        ),
        polls: nextPolls,
      });
    }
  }

  const pollCode = (part: number): PollCode => ({
    sources: options[part] ?? [],
    canAdd: (pinned[part]?.length ?? 0) + optionCode(part) < MAX_POST_SOURCES,
    field: (option, close) => (
      <CodeField
        known={pickerRepos}
        onCancel={close}
        onAdd={(source) => {
          const code = [...(pinnedOptions[part] ?? [])];
          while (code.length < option) code.push(null);
          code[option] = sourceParamFrom(source);
          go({ options: setAt(pinnedOptions, part, code) });
        }}
      />
    ),
    remove: (option) =>
      go({
        options: setAt(
          pinnedOptions,
          part,
          (pinnedOptions[part] ?? []).map((p, j) => (j === option ? null : p)),
        ),
      }),
  });

  const thread = bodies.length > 1;
  const canPost =
    !pending &&
    editingOriginal === null &&
    bodies.every((b) => b.trim().length > 0 && b.length <= MAX_BODY) &&
    bodies.length <= MAX_COMPOSE_PARTS &&
    imagesReady(uploads.all) &&
    polls.every((p, i) => !p || i >= bodies.length || pollDraftValid(p));

  /** A part's poll as publishing sends it. Replies have none. */
  const pollInput = (part: number) => {
    const poll = polls[part];
    if (!poll || replyToId) return null;
    const code = pinnedOptions[part] ?? [];
    return {
      options: poll.options,
      duration: poll.duration,
      ...(optionCode(part) > 0 ? { sources: poll.options.map((_, i) => (code[i] ? toRef(code[i]) : null)) } : {}),
    };
  };
  const imagesOf = (part: number) =>
    uploads
      .of(part)
      .map((i) =>
        i.durationMs !== null ? { storageId: i.storageId!, durationMs: i.durationMs } : { storageId: i.storageId! },
      );
  const diffRef = (d: PartDiff) => ({
    owner: d.view.owner,
    repo: d.view.repo,
    baseSha: d.view.baseSha,
    headSha: d.view.headSha,
    ...(d.view.fork ? { fork: d.view.fork } : {}),
    path: d.view.path,
    ...(d.section ? { section: d.section } : {}),
  });
  const hasImages = uploads.all.length > 0;

  /** Published or scheduled: the draft has served its purpose. */
  function finished() {
    clearDraft();
    if (draftId.current) void removeDraft({ draftId: draftId.current }).catch(() => {});
    draftId.current = null;
  }

  async function submit() {
    if (!canPost) return;
    setPending(true);
    setError(null);
    const refs = bodies.map((_, i) =>
      (pinned[i] ?? []).map((p, j) => ({
        ...toRef(p),
        ...(proposals[`${i}:${j}`] !== undefined ? { proposed: proposals[`${i}:${j}`] } : {}),
      })),
    );
    // Each part as a post of its own: its code or change, and its poll.
    const partOf = (i: number) => {
      const d = diffs[i];
      const poll = pollInput(i);
      const original = originals[i] ?? null;
      return {
        body: bodies[i]!,
        sources: d ? [] : refs[i]!,
        ...(d ? { diff: diffRef(d) } : {}),
        ...(poll ? { poll } : {}),
        ...(original ? { original } : {}),
      };
    };
    try {
      if (schedule) {
        const runAt = new Date(schedule.value).getTime();
        if (Number.isNaN(runAt)) {
          setError("Choose when to publish.");
          setPending(false);
          return;
        }
        await schedulePost({ parts: bodies.map((_, i) => partOf(i)), quoteOfId, question, poll: null, runAt });
        finished();
        router.push("/compose/drafts");
        return;
      }
      let postId: Id<"posts">;
      if (thread) {
        postId = await publishThread({
          parts: bodies.map((_, i) => ({ ...partOf(i), images: imagesOf(i) })),
          quoteOfId,
          question,
        });
      } else {
        const first = partOf(0);
        const fetches = !!first.diff || !!first.original || first.sources.length > 0 || optionCode(0) > 0;
        if (fetches) {
          postId = await publish({
            ...first,
            diff: first.diff ?? null,
            original: first.original ?? null,
            poll: first.poll ?? null,
            replyToId,
            quoteOfId,
            question: !replyToId && question,
            images: imagesOf(0),
          });
        } else if (replyToId) {
          postId = await reply({ postId: replyToId, body: first.body, images: imagesOf(0) });
        } else {
          postId = await createText({
            body: first.body,
            quoteOfId,
            question,
            poll: first.poll ?? null,
            images: imagesOf(0),
          });
        }
      }
      finished();
      router.push(`/posts/${postId}`);
    } catch (e) {
      setError(errorMessage(e));
      setPending(false);
    }
  }

  // The repositories the post quotes, for the file picker and Compare's suggestions.
  const pickerRepos: PickerRepo[] = [];
  for (const s of [...pinned.flat(), ...pinnedOptions.flat()]) {
    if (!s) continue;
    if (
      !pickerRepos.some(
        (r) => r.owner.toLowerCase() === s.owner.toLowerCase() && r.repo.toLowerCase() === s.repo.toLowerCase(),
      )
    )
      pickerRepos.push({ owner: s.owner, repo: s.repo, sha: s.sha });
  }
  const last = bodies.length - 1;
  const canAddCode = (part: number) =>
    !diffs[part] && !originals[part] && (pinned[part]?.length ?? 0) + optionCode(part) < MAX_POST_SOURCES;
  // A part can have its own code only when it quotes nothing from a repository.
  const canAddOwn = (part: number) => !diffs[part] && (pinned[part]?.length ?? 0) + optionCode(part) === 0;
  const canFind = !previewing && canAddCode(last);

  // ⌘K / Ctrl+K opens the file picker.
  useEffect(() => {
    if (!canFind) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setFinding(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canFind]);

  return (
    <>
      <FilePicker
        repos={pickerRepos}
        open={finding}
        onClose={() => setFinding(false)}
        onPick={(r, path) => {
          // The reader offers "Add to post" for this draft, even before it has code.
          const saved = readDraft();
          if (saved) writeDraft({ ...saved, picking: true });
          setFinding(false);
          router.push(readerBlobUrl(r.owner, r.repo, r.sha, path));
        }}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <ol>
          {bodies.map((body, i) => {
            const diff = diffs[i] ?? null;
            const images = uploads.of(i);
            const poll = polls[i] ?? null;
            const original = originals[i] ?? null;
            return (
              <Part
                key={i}
                index={i}
                count={bodies.length}
                body={body}
                mentionContext={{ replyToId, quoteOfId }}
                preview={previewing}
                proposals={(parts[i] ?? []).map((_, j) => proposals[`${i}:${j}`])}
                onPropose={(j, text) =>
                  setProposals((all) => {
                    const next = { ...all };
                    if (text === null) delete next[`${i}:${j}`];
                    else next[`${i}:${j}`] = text;
                    return next;
                  })
                }
                sources={parts[i] ?? []}
                avatar={viewer ? { src: viewer.avatarUrl, name: viewer.login } : null}
                adding={adding === i}
                canAddCode={canAddCode(i)}
                onChange={(text) => setBodies((b) => b.map((x, j) => (j === i ? text : x)))}
                onSubmitShortcut={() => void submit()}
                onToggleAdd={() => {
                  setAdding((a) => (a === i ? null : i));
                  setChanging(null);
                }}
                // The reader's "Add to post" adds to the last part, so the picker is offered there.
                onFind={i === last && canFind ? () => setFinding(true) : null}
                change={
                  !diff
                    ? {
                        open: changing === i,
                        toggle: () => {
                          setChanging((c) => (c === i ? null : i));
                          setAdding(null);
                        },
                        repo: pickerRepos[0] ? `${pickerRepos[0].owner}/${pickerRepos[0].repo}` : "",
                        known: pickerRepos,
                        compare: (repo, base, head) => goWith(i, { compare: repo, base, head }),
                        edit: (s) =>
                          goWith(i, {
                            link: githubBlobUrl(s.owner, s.repo, s.commitSha, s.path, {
                              start: s.startLine,
                              end: s.endLine,
                            }),
                            edit: "1",
                          }),
                      }
                    : null
                }
                known={pickerRepos}
                onAddCode={(source) => {
                  setAdding(null);
                  go({ pinned: setAt(pinned, i, [...(pinned[i] ?? []), sourceParamFrom(source)]) });
                }}
                onAddOriginal={
                  canAddOwn(i)
                    ? (o) => {
                        setAdding(null);
                        setOriginals((all) => setAt(all, i, o));
                      }
                    : null
                }
                onRemoveSource={(j) => removeSource(i, j)}
                onRemove={i > 0 ? () => removePart(i) : undefined}
                question={
                  i === 0 && !replyToId
                    ? {
                        on: question,
                        toggle: () => {
                          setQuestion((q) => !q);
                          if (polls[0]) dropPoll(0);
                        },
                      }
                    : null
                }
                images={{
                  list: images,
                  canAdd: !poll && canAddMedia(images),
                  add: (files) => void uploads.add(i, files),
                  remove: uploads.remove,
                }}
                poll={
                  !replyToId && images.length === 0
                    ? {
                        draft: poll,
                        toggle: () => {
                          if (poll) dropPoll(i);
                          else setPolls(setAt(polls, i, newPollDraft()));
                          if (i === 0) setQuestion(false);
                        },
                        change: (next) => setPolls((all) => setAt(all, i, next)),
                        remove: (option) => removeOption(i, option),
                        code: pollCode(i),
                      }
                    : null
                }
                attachment={
                  diff || original || (i === 0 && quoted) ? (
                    <>
                      {original &&
                        (editingOriginal === i && !previewing ? (
                          <OriginalField
                            initial={original}
                            onAdd={(o) => {
                              setOriginals((all) => setAt(all, i, o));
                              setEditingOriginal(null);
                            }}
                            onCancel={() => setEditingOriginal(null)}
                          />
                        ) : previewing ? (
                          <OriginalCard original={original} />
                        ) : (
                          <OriginalCard
                            original={original}
                            collapseAfter={10}
                            actions={
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditingOriginal(i)}
                                  aria-label="Edit your code"
                                  title="Edit"
                                  className={CARD_ACTION}
                                >
                                  <PencilIcon className="size-[15px]" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOriginals((all) => setAt(all, i, null));
                                    setEditingOriginal(null);
                                  }}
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
                      {diff &&
                        (previewing ? (
                          <DiffCard diff={diff.view} />
                        ) : (
                          <DiffCard
                            diff={diff.view}
                            collapseAfter={30}
                            actions={
                              <button
                                type="button"
                                onClick={() => go({ diffs: setAt(diffs, i, null) })}
                                aria-label="Remove the change"
                                title="Remove"
                                className={CARD_ACTION}
                              >
                                <Cross2Icon />
                              </button>
                            }
                          />
                        ))}
                      {i === 0 && quoted && (
                        <QuotedPost quoted={quoted} className={diff || original ? "mt-3" : undefined} />
                      )}
                    </>
                  ) : null
                }
              />
            );
          })}
        </ol>
        {error && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {error}
          </p>
        )}
        {schedule && (
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-line px-3 py-2">
            <ClockIcon className="size-[18px] shrink-0 text-accent" />
            <label htmlFor={`${formId}-at`} className="sr-only">
              Publish at
            </label>
            <input
              id={`${formId}-at`}
              type="datetime-local"
              value={schedule.value}
              min={schedule.min}
              max={schedule.max}
              required
              onChange={(e) => setSchedule({ ...schedule, value: e.target.value })}
              className="min-w-0 flex-1 bg-transparent text-[15px] tabular-nums focus:outline-none"
            />
          </div>
        )}
        <div className="mt-2 flex items-center justify-between gap-3 border-t border-line pt-3">
          <div className="-ml-1.5 flex items-center gap-1">
            {!replyToId && bodies.length < MAX_COMPOSE_PARTS && !previewing && (
              <button
                type="button"
                onClick={() => {
                  setBodies((b) => [...b, ""]);
                  setAdding(null);
                  setChanging(null);
                }}
                aria-label="Add another post to this thread"
                title="Add to thread"
                className="grid size-9 place-items-center rounded-full text-ink-3 transition-colors hover:bg-accent/10 hover:text-accent"
              >
                <PlusIcon className="size-[18px]" />
              </button>
            )}
            {/* Images can't wait: unused uploads are cleared daily. */}
            {!replyToId && !hasImages && (
              <button
                type="button"
                onClick={() => {
                  const now = Date.now();
                  // An hour ahead, on a five-minute mark.
                  const start = Math.ceil((now + 60 * 60 * 1000) / 300_000) * 300_000;
                  setSchedule((s) =>
                    s
                      ? null
                      : {
                          value: toLocalInput(start),
                          min: toLocalInput(now + MIN_SCHEDULE_MS),
                          max: toLocalInput(now + MAX_SCHEDULE_MS),
                        },
                  );
                }}
                aria-pressed={schedule !== null}
                aria-label="Schedule"
                title={schedule ? "Post now instead" : "Schedule"}
                className={cn(
                  "grid size-9 place-items-center rounded-full text-ink-3 transition-colors hover:bg-accent/10 hover:text-accent",
                  schedule && "text-accent",
                )}
              >
                <ClockIcon active={schedule !== null} className="size-[19px]" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setPreviewing((p) => !p);
                setAdding(null);
                setChanging(null);
              }}
              aria-pressed={previewing}
              aria-label="Preview"
              title={previewing ? "Back to editing" : "Preview"}
              className={cn(
                "grid size-9 place-items-center rounded-full text-ink-3 transition-colors hover:bg-accent/10 hover:text-accent",
                previewing && "text-accent",
              )}
            >
              <EyeIcon active={previewing} className="size-[19px]" />
            </button>
          </div>
          <p className="text-xs text-ink-3 max-sm:hidden">Markdown works. ⌘/Ctrl + Enter to post.</p>
          <Button type="submit" size="sm" disabled={!canPost} className="ml-auto">
            {schedule
              ? pending
                ? "Scheduling…"
                : "Schedule"
              : pending
                ? diffs.some(Boolean) || parts.some((p) => p.length > 0) || pinnedOptions.some((o) => o.some(Boolean))
                  ? "Checking source…"
                  : "Posting…"
                : thread
                  ? "Post all"
                  : replyToId
                    ? "Reply"
                    : "Post"}
          </Button>
        </div>
      </form>
    </>
  );
}

/** `list` with `value` at `index`, padding with nulls or empties as needed. */
function setAt<T>(list: T[], index: number, value: T): T[] {
  const next = [...list];
  while (next.length < index) next.push((Array.isArray(value) ? [] : null) as T);
  next[index] = value;
  return next;
}

function Part({
  index,
  count,
  body,
  preview,
  proposals,
  onPropose,
  sources,
  avatar,
  adding,
  canAddCode,
  onChange,
  onSubmitShortcut,
  onToggleAdd,
  onFind,
  onAddCode,
  onAddOriginal,
  known,
  onRemoveSource,
  onRemove,
  attachment,
  question,
  poll,
  images,
  change,
  mentionContext,
}: {
  /** What the post replies to or quotes, for tagging people (F54). */
  mentionContext: MentionContext;
  /** The first part of a single post can show a change: compared on GitHub, or edited here. */
  change: {
    open: boolean;
    toggle: () => void;
    repo: string;
    known: { owner: string; repo: string }[];
    compare: (repo: string, base: string, head: string) => void;
    edit: (source: SourceRef) => void;
  } | null;
  /** The only part of a post can carry images. */
  images: {
    list: DraftImage[];
    canAdd: boolean;
    add: (files: File[]) => void;
    remove: (key: string) => void;
  } | null;
  /** The only part of a new post can carry a poll. */
  poll: {
    draft: PollDraft | null;
    toggle: () => void;
    change: (poll: PollDraft) => void;
    remove: (option: number) => void;
    code: PollCode;
  } | null;
  /** The first part of a new post can be asked as a question. */
  question: { on: boolean; toggle: () => void } | null;
  index: number;
  count: number;
  body: string;
  /** Show the part as it will be published, instead of the editor. */
  preview: boolean;
  /** Each excerpt's suggested change, if one is being written. */
  proposals: (string | undefined)[];
  onPropose: (index: number, text: string | null) => void;
  sources: SourceRef[];
  avatar: { src: string | null; name: string } | null;
  adding: boolean;
  canAddCode: boolean;
  onChange: (text: string) => void;
  onSubmitShortcut: () => void;
  onToggleAdd: () => void;
  /** Opens the file picker; on the last part only, where the reader adds code. */
  onFind: (() => void) | null;
  onAddCode: (source: SourceRef) => void;
  /** Adds the part's own code; null when the part already quotes a repository. */
  onAddOriginal: ((original: OriginalCode) => void) | null;
  /** Repositories the post already quotes, suggested first. */
  known: { owner: string; repo: string }[];
  onRemoveSource: (index: number) => void;
  onRemove?: () => void;
  attachment: React.ReactNode;
}) {
  const id = useId();
  const thread = count > 1;
  const last = index === count - 1;
  const mention = useMentionPicker({ value: body, onChange, context: mentionContext });
  const withProposals = sources.map((s, j) => (proposals[j] === undefined ? s : { ...s, proposed: proposals[j] }));
  return (
    // On phones the avatar column (and its thread line) is hidden, so a hairline separates the parts.
    <li className={cn("flex gap-3", index > 0 && "max-sm:border-t max-sm:border-line max-sm:pt-2")}>
      {avatar && (
        <div className="flex flex-col items-center max-sm:hidden">
          <Avatar src={avatar.src} name={avatar.name} size={40} />
          {/* The thread line joins each part to the next. */}
          {thread && !last && <span aria-hidden className="mt-1 w-0.5 flex-1 rounded-full bg-line" />}
        </div>
      )}
      {preview ? (
        <div className={cn("min-w-0 flex-1 pt-1", thread && !last && "pb-4")}>
          {body.trim() && <PostBody text={body} />}
          {sources.length > 1 ? (
            <SourceTabs sources={withProposals} className="mt-3" />
          ) : (
            withProposals.map((source, j) => <SourceCard key={j} source={source} className="mt-3" collapseAfter={14} />)
          )}
          {images && images.list.length > 0 && (
            <PostImages
              images={images.list.map((i) => ({ url: i.preview, durationMs: i.durationMs }))}
              className="mt-3"
            />
          )}
          {poll?.draft && <PollPreview poll={poll.draft} sources={poll.code.sources} />}
          {attachment && <div className="mt-3">{attachment}</div>}
        </div>
      ) : (
        <div className={cn("min-w-0 flex-1", thread && !last && "pb-4")}>
          {sources.length > 0 && (
            <ul className="mb-2 space-y-3 pt-1">
              {sources.map((preview, j) => (
                <li key={`${preview.path}:${preview.startLine}-${preview.endLine}:${j}`}>
                  <SourceCard
                    source={withProposals[j]!}
                    collapseAfter={sources.length > 1 ? 12 : 30}
                    actions={
                      <>
                        {/* Labelled, unlike the card's other buttons: what it does isn't obvious from a pencil. */}
                        <button
                          type="button"
                          onClick={() => (proposals[j] === undefined ? onPropose(j, preview.code) : onPropose(j, null))}
                          aria-pressed={proposals[j] !== undefined}
                          aria-label={
                            proposals[j] === undefined
                              ? "Edit these lines to suggest a change"
                              : "Discard the suggested change"
                          }
                          title={
                            proposals[j] === undefined
                              ? "Edit these lines; the post shows your change as a diff"
                              : "Discard your change"
                          }
                          className={cn(
                            "inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2 text-[12px] font-medium transition-colors",
                            proposals[j] === undefined
                              ? "text-ink-2 hover:bg-accent/10 hover:text-accent"
                              : "bg-accent/10 text-accent hover:bg-accent/15",
                          )}
                        >
                          {proposals[j] === undefined ? (
                            <PencilIcon className="size-[14px]" />
                          ) : (
                            <ResetIcon className="size-[13px]" />
                          )}
                          {proposals[j] === undefined ? "Edit" : "Discard"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveSource(j)}
                          aria-label={`Remove ${preview.path.split("/").pop()}`}
                          title="Remove"
                          className={CARD_ACTION}
                        >
                          <Cross2Icon />
                        </button>
                      </>
                    }
                  />
                  {proposals[j] !== undefined && (
                    <CodeEditor
                      value={proposals[j]!}
                      original={preview.code}
                      language={preview.language}
                      startLine={preview.startLine}
                      path={preview.path}
                      onChange={(text) => onPropose(j, text)}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-start gap-1">
            <label htmlFor={id} className="sr-only">
              {thread
                ? `Post ${index + 1} of ${count}`
                : sources.length > 0
                  ? "What do you want to say about this code?"
                  : "Write a post"}
            </label>
            <textarea
              id={id}
              // Grows to its text again when coming back from the preview.
              ref={(el) => {
                if (el) autoGrow(el);
              }}
              value={body}
              autoFocus={index === 0 || (last && body === "")}
              {...mention.fieldProps}
              onChange={(e) => {
                onChange(e.target.value);
                autoGrow(e.target);
              }}
              onKeyDown={(e) => {
                if (mention.onKeyDown(e)) return;
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  onSubmitShortcut();
                }
              }}
              rows={thread ? 2 : 4}
              placeholder={
                index > 0
                  ? "Add another post"
                  : question?.on
                    ? "What do you want to know?"
                    : sources.length > 0
                      ? "What's interesting about this code?"
                      : attachment
                        ? "Add a comment"
                        : "What are you reading?"
              }
              className="block min-w-0 flex-1 resize-none bg-transparent py-2 font-serif text-[19px] leading-relaxed placeholder:text-ink-3 focus:outline-none"
            />
            {mention.popover}
            {onRemove && (
              <button
                type="button"
                onClick={onRemove}
                aria-label={`Remove post ${index + 1}`}
                title="Remove"
                className="mt-1.5 grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink"
              >
                <Cross2Icon />
              </button>
            )}
          </div>
          <TagLimitNote text={body} className="mb-2" />
          {images && <ImageFields images={images.list} onRemove={images.remove} />}
          {poll?.draft && (
            <PollFields poll={poll.draft} onChange={poll.change} onRemove={poll.remove} code={poll.code} />
          )}
          {attachment && <div className="mb-3">{attachment}</div>}
          {adding && (
            <CodeChooser
              known={known}
              own={!!onAddOriginal}
              onAdd={onAddCode}
              onAddOriginal={(o) => onAddOriginal?.(o)}
              onCancel={onToggleAdd}
              className="mb-2"
            />
          )}
          {change?.open && (
            <ChangeField
              repo={change.repo}
              known={change.known}
              onCompare={change.compare}
              onEdit={change.edit}
              onCancel={change.toggle}
            />
          )}
          <div className="flex items-center gap-2">
            {canAddCode && (
              <button
                type="button"
                onClick={onToggleAdd}
                aria-expanded={adding}
                aria-label="Add code"
                title="Add code"
                className={cn(
                  "-ml-1.5 grid size-9 place-items-center rounded-full text-ink-3 transition-colors hover:bg-accent/10 hover:text-accent",
                  adding && "text-accent",
                )}
              >
                <AddCodeIcon active={adding} className="size-[19px]" />
              </button>
            )}
            {onFind && (
              <button
                type="button"
                onClick={onFind}
                aria-label="Find a file to quote"
                title="Find a file (⌘K)"
                className={cn(
                  "grid size-9 place-items-center rounded-full text-ink-3 transition-colors hover:bg-accent/10 hover:text-accent",
                  !canAddCode && "-ml-1.5",
                )}
              >
                <FindFileIcon className="size-[19px]" />
              </button>
            )}
            {change && (
              <button
                type="button"
                onClick={change.toggle}
                aria-expanded={change.open}
                aria-label="Add a change: compare versions or edit code"
                title="Add a change"
                className={cn(
                  "grid size-9 place-items-center rounded-full text-ink-3 transition-colors hover:bg-accent/10 hover:text-accent",
                  !canAddCode && "-ml-1.5",
                  change.open && "text-accent",
                )}
              >
                <ChangeIcon active={change.open} className="size-[19px]" />
              </button>
            )}
            {images?.canAdd && (
              <label
                title="Add images or a video"
                className={cn(
                  "grid size-9 cursor-pointer place-items-center rounded-full text-ink-3 transition-colors focus-within:ring-2 focus-within:ring-accent/40 hover:bg-accent/10 hover:text-accent",
                  !canAddCode && !change && "-ml-1.5",
                )}
              >
                <ImageIcon className="size-[19px]" />
                <input
                  type="file"
                  accept={IMAGE_ACCEPT}
                  multiple
                  aria-label="Add images or a video"
                  className="sr-only"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    e.target.value = "";
                    if (files.length > 0) images.add(files);
                  }}
                />
              </label>
            )}
            {question && (
              <button
                type="button"
                onClick={question.toggle}
                aria-pressed={question.on}
                aria-label="Ask as a question"
                title={question.on ? "Asking a question" : "Ask as a question"}
                className={cn(
                  "grid size-9 place-items-center rounded-full text-ink-3 transition-colors hover:bg-accent/10 hover:text-accent",
                  !canAddCode && !change && !images?.canAdd && "-ml-1.5",
                  question.on && "text-accent",
                )}
              >
                <QuestionIcon active={question.on} className="size-[19px]" />
              </button>
            )}
            {poll && (
              <button
                type="button"
                onClick={poll.toggle}
                aria-pressed={poll.draft !== null}
                aria-label="Add a poll"
                title={poll.draft ? "Remove the poll" : "Add a poll"}
                className={cn(
                  "grid size-9 place-items-center rounded-full text-ink-3 transition-colors hover:bg-accent/10 hover:text-accent",
                  poll.draft && "text-accent",
                )}
              >
                <PollIcon active={poll.draft !== null} className="size-[19px]" />
              </button>
            )}
            <span className="ml-auto">
              <Remaining length={body.length} />
            </span>
          </div>
        </div>
      )}
    </li>
  );
}

/** Coordinates as publishing sends them. */
function toRef(p: SourceParam) {
  return {
    owner: p.owner,
    repo: p.repo,
    commitSha: p.sha ?? "",
    ref: p.ref,
    path: p.path,
    startLine: p.start,
    endLine: p.end,
    ...(p.ranges ? { ranges: p.ranges } : {}),
  };
}

/** A poll draft with at least `count` options (up to the most a poll has). */
function withOptions(poll: PollDraft, count: number): PollDraft {
  const options = [...poll.options];
  while (options.length < Math.min(count, MAX_POLL_OPTIONS)) options.push("");
  return { ...poll, options };
}

/** A time as a `datetime-local` value, in the browser's time zone. */
function toLocalInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Moves suggestions to new `part:index` keys; `to` returns null to drop one. */
function rekey(
  proposals: Record<string, string>,
  to: (part: number, index: number) => [number, number] | null,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, text] of Object.entries(proposals)) {
    const [p, j] = key.split(":").map(Number);
    const next = to(p!, j!);
    if (next) out[`${next[0]}:${next[1]}`] = text;
  }
  return out;
}
