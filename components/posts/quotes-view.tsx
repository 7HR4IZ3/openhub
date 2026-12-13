"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { PageHeader } from "@/components/shell/page-header";
import { PostList, PostSkeletons } from "./post-list";

/** The posts that quote a post, newest first. */
export function QuotesView({ postId }: { postId: string }) {
  const post = useQuery(api.posts.get, { postId });
  const back = `/posts/${postId}`;
  if (post === undefined) {
    return (
      <>
        <PageHeader title="Quotes" back={back} />
        <PostSkeletons />
      </>
    );
  }
  if (post === null || post.removed) {
    return (
      <>
        <PageHeader title="Quotes" back="/" />
        <p className="px-6 py-16 text-center font-serif text-xl">This post doesn&apos;t exist.</p>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Quotes" back={back} />
      <PostList
        source={{ kind: "quotes", postId: post._id }}
        empty={<p className="px-4 py-12 text-center text-sm text-ink-3">No quotes yet.</p>}
      />
    </>
  );
}
