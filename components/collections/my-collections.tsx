"use client";

import { PlusIcon } from "@radix-ui/react-icons";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useViewer } from "@/components/shell/account";
import { PostSkeletons } from "@/components/posts/post-list";
import { Button } from "@/components/ui/button";
import { CollectionDialog } from "./collection-dialog";
import { CollectionList } from "./collection-list";

/** The Collections tab of the library: yours, public and private, and New collection. */
export function MyCollections() {
  const { viewer } = useViewer();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  if (!viewer) return <PostSkeletons count={2} />;
  return (
    <>
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <p className="text-[13px] text-ink-3">Public ones show on your profile.</p>
        <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
          <PlusIcon /> New collection
        </Button>
      </div>
      <CollectionList
        ownerId={viewer._id}
        login={viewer.login}
        empty={
          <div className="px-6 py-16 text-center">
            <p className="font-serif text-xl">Gather code that belongs together</p>
            <p className="mx-auto mt-2 max-w-[42ch] text-sm text-ink-2">
              A collection is an ordered list of your snippets and posts, with a note on each. Share it, or keep it to
              yourself.
            </p>
          </div>
        }
      />
      {creating && (
        <CollectionDialog
          open
          editing={null}
          onClose={() => setCreating(false)}
          onCreated={(c) => router.push(`/u/${viewer.login}/c/${c.slug}`)}
        />
      )}
    </>
  );
}
