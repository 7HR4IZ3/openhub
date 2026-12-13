"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { PageHeader } from "@/components/shell/page-header";
import { Comments } from "./comments";
import { PostCard } from "./post-card";
import { PostSkeletons } from "./post-list";

export function PostDetail({ postId }: { postId: string }) {
  const post = useQuery(api.posts.get, { postId });
  return (
    <>
      <PageHeader title="Post" back="/" />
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
