"use client";

import { ArrowLeftIcon } from "@radix-ui/react-icons";
import { useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { PageHeader } from "@/components/shell/app-shell";
import { Comments } from "./comments";
import { PostCard } from "./post-card";
import { PostSkeletons } from "./post-list";

export function PostDetail({ postId }: { postId: string }) {
  const post = useQuery(api.posts.get, { postId });
  const router = useRouter();
  return (
    <>
      <PageHeader>
        <div className="flex h-14 items-center gap-3">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}
            className="-ml-2 rounded-full p-2 hover:bg-sunken"
            aria-label="Back"
          >
            <ArrowLeftIcon className="size-5" />
          </button>
          <h1 className="font-serif text-[21px] font-semibold tracking-tight">Post</h1>
        </div>
      </PageHeader>
      {post === undefined ? (
        <PostSkeletons count={1} />
      ) : post === null ? (
        <div className="px-6 py-16 text-center">
          <p className="font-serif text-xl">This post doesn&apos;t exist.</p>
          <p className="mt-2 text-sm text-ink-2">It may have been deleted by its author.</p>
          <Link href="/" className="mt-4 inline-block text-sm font-medium text-accent hover:underline">
            Back to Home
          </Link>
        </div>
      ) : (
        <>
          <PostCard post={post} detail />
          <Comments postId={post._id} />
        </>
      )}
    </>
  );
}
