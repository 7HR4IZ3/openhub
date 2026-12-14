"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  ChevronRightIcon,
  CircleBackslashIcon,
  DotsHorizontalIcon,
  ExclamationTriangleIcon,
  GitHubLogoIcon,
  Pencil1Icon,
  SpeakerOffIcon,
  TrashIcon,
} from "@radix-ui/react-icons";
import { useConvexAuth, useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { PostView } from "@/convex/model";
import { FolderChoices } from "@/components/bookmarks/folder-choices";
import { useAddToCollection } from "@/components/collections/add-to-collection";
import { ReportDialog } from "@/components/moderation/report-dialog";
import { CopyAsImage, CopyEmbedCode } from "@/components/posts/share-items";
import { SaveToLibrary } from "@/components/snippets/save-to-library";
import { AnsweredIcon, FolderIcon, HeartIcon, PinIcon, QuoteIcon } from "@/components/ui/action-icons";
import type { DeferredProps } from "@/components/ui/deferred-menu";
import { MENU_CONTENT, MENU_ITEM, MENU_TRIGGER } from "@/components/ui/menu";
import { NameDialog } from "@/components/ui/name-dialog";
import { newIssueUrl } from "@/lib/github-issue";
import { MAX_FOLDER_NAME } from "@/lib/source";
import { cn, formatCount } from "@/lib/utils";
import { blockQuestion } from "./block-question";
import { canEdit } from "./edit-post";
import { reactionTotal, type AnswerFor } from "./post-card";

/*
 * A post's "…" menu, split from the card: its mutations, dialogs and share
 * items load when someone first reaches for the button, not with every card.
 */
export default function PostMenu({
  post,
  detail,
  answerFor,
  onEdit,
  openedAt: initialOpenedAt,
}: {
  post: PostView;
  detail: boolean;
  answerFor: AnswerFor | null;
  onEdit: () => void;
} & DeferredProps) {
  const remove = useMutation(api.posts.remove);
  const accept = useMutation(api.posts.acceptAnswer);
  const muteUser = useMutation(api.privacy.muteUser);
  const muteRepo = useMutation(api.privacy.muteRepo);
  const block = useMutation(api.privacy.block);
  const router = useRouter();
  const [reporting, setReporting] = useState(false);
  const [newFolder, setNewFolder] = useState(false);
  // Read when the menu opens, so the Edit item shows only inside the edit window.
  const [openedAt, setOpenedAt] = useState(initialOpenedAt ?? 0);
  const createFolder = useMutation(api.bookmarks.createFolder);
  const moveBookmark = useMutation(api.bookmarks.move);
  const pin = useMutation(api.users.pin);
  const { isAuthenticated } = useConvexAuth();
  // Keeps the menu from taking focus back from the report dialog as it closes.
  const toDialog = useRef(false);
  const collections = useAddToCollection({ kind: "post", id: post._id }, () => {
    toDialog.current = true;
  });
  const collectable = !post.removed && !post.held;
  const author = post.author;
  const source = post.sources[0];
  return (
    <>
      <Menu.Root defaultOpen={initialOpenedAt !== null} onOpenChange={(open) => open && setOpenedAt(Date.now())}>
        <Menu.Trigger className={MENU_TRIGGER} aria-label="Post options">
          <DotsHorizontalIcon />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            align="end"
            sideOffset={4}
            className={MENU_CONTENT}
            onCloseAutoFocus={(e) => {
              if (toDialog.current) e.preventDefault();
              toDialog.current = false;
            }}
          >
            {answerFor && !post.viewerIsAuthor && (
              <Menu.Item
                onSelect={() =>
                  void accept({ postId: answerFor.questionId, replyId: answerFor.accepted ? null : post._id })
                }
                className={MENU_ITEM}
              >
                <AnsweredIcon className="size-[15px]" /> {answerFor.accepted ? "Undo accept" : "Accept answer"}
              </Menu.Item>
            )}
            {detail && reactionTotal(post) > 0 && (
              <Menu.Item onSelect={() => router.push(`/posts/${post._id}/reactions`)} className={MENU_ITEM}>
                <HeartIcon className="size-[15px]" /> See reactions ({formatCount(reactionTotal(post))})
              </Menu.Item>
            )}
            {detail && post.quoteCount > 0 && (
              <Menu.Item onSelect={() => router.push(`/posts/${post._id}/quotes`)} className={MENU_ITEM}>
                <QuoteIcon className="size-[15px]" /> See quotes ({formatCount(post.quoteCount)})
              </Menu.Item>
            )}
            {isAuthenticated && <SaveToLibrary post={post} />}
            <CopyAsImage post={post} />
            <CopyEmbedCode post={post} />
            {collectable && (source || post.diff) && (
              <Menu.Item
                onSelect={() => {
                  const url = newIssueUrl({
                    url: `${window.location.origin}/posts/${post._id}`,
                    body: post.body,
                    sources: post.sources,
                    diff: post.diff,
                  });
                  if (url) window.open(url, "_blank", "noopener,noreferrer");
                }}
                className={MENU_ITEM}
              >
                <GitHubLogoIcon /> Open an issue on GitHub
              </Menu.Item>
            )}
            {isAuthenticated && collectable && collections.submenu}
            {post.viewerBookmarked && (
              <Menu.Sub>
                <Menu.SubTrigger className={MENU_ITEM}>
                  <FolderIcon className="size-[15px]" /> Move to folder
                  <ChevronRightIcon className="ml-auto text-ink-3" />
                </Menu.SubTrigger>
                <Menu.Portal>
                  <Menu.SubContent sideOffset={4} collisionPadding={8} className={MENU_CONTENT}>
                    <FolderChoices
                      postId={post._id}
                      onNew={() => {
                        toDialog.current = true;
                        setNewFolder(true);
                      }}
                    />
                  </Menu.SubContent>
                </Menu.Portal>
              </Menu.Sub>
            )}
            {post.viewerIsAuthor && collectable && !post.replyToId && (
              <Menu.Item onSelect={() => void pin({ postId: post.pinned ? null : post._id })} className={MENU_ITEM}>
                <PinIcon active={post.pinned} className="size-[15px]" />{" "}
                {post.pinned ? "Unpin from profile" : "Pin to profile"}
              </Menu.Item>
            )}
            {canEdit(post, openedAt) && (
              <Menu.Item onSelect={onEdit} className={MENU_ITEM}>
                <Pencil1Icon /> Edit post
              </Menu.Item>
            )}
            {post.viewerIsAuthor ? (
              <Menu.Item
                onSelect={async () => {
                  if (!window.confirm("Delete this post? This can't be undone.")) return;
                  await remove({ postId: post._id });
                  if (detail && post.replyCount === 0) {
                    router.push(post.replyToId ? `/posts/${post.replyToId}` : "/");
                  }
                }}
                className={cn(MENU_ITEM, "text-danger")}
              >
                <TrashIcon /> Delete post
              </Menu.Item>
            ) : (
              isAuthenticated &&
              author && (
                <>
                  <Menu.Item onSelect={() => void muteUser({ userId: author._id, muted: true })} className={MENU_ITEM}>
                    <SpeakerOffIcon /> Mute @{author.login}
                  </Menu.Item>
                  {source && (
                    <Menu.Item
                      onSelect={() => void muteRepo({ owner: source.owner, repo: source.repo, muted: true })}
                      className={MENU_ITEM}
                    >
                      <SpeakerOffIcon /> Mute {source.owner}/{source.repo}
                    </Menu.Item>
                  )}
                  <Menu.Item
                    onSelect={async () => {
                      if (!window.confirm(blockQuestion(author.login))) return;
                      await block({ userId: author._id });
                      if (detail) router.push("/");
                    }}
                    className={cn(MENU_ITEM, "text-danger")}
                  >
                    <CircleBackslashIcon /> Block @{author.login}
                  </Menu.Item>
                  <Menu.Item
                    onSelect={() => {
                      toDialog.current = true;
                      setReporting(true);
                    }}
                    className={cn(MENU_ITEM, "text-danger")}
                  >
                    <ExclamationTriangleIcon /> Report post
                  </Menu.Item>
                </>
              )
            )}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      {collections.dialog}
      {newFolder && (
        <NameDialog
          title="New folder"
          action="Create and move"
          maxLength={MAX_FOLDER_NAME}
          open
          onClose={() => setNewFolder(false)}
          onSave={async (name) => {
            const folderId = await createFolder({ name });
            await moveBookmark({ postId: post._id, folderId });
          }}
        />
      )}
      {!post.viewerIsAuthor && author && (
        <ReportDialog
          target={{ kind: "post", id: post._id }}
          subject="this post"
          open={reporting}
          onClose={() => setReporting(false)}
        />
      )}
    </>
  );
}
