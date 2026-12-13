import type { Metadata } from "next";
import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { Seeded } from "@/components/data/seeded";
import { PostDetail } from "@/components/posts/post-detail";
import type { PostView } from "@/convex/model";
import { seedPage, seedQuery } from "@/lib/seed";
import { REPLIES_PAGE, seedKey, type Seeds } from "@/lib/seed-key";

/** The post, its replies, and its thread or the posts above it, loaded as the reader. */
async function postSeeds(postId: string): Promise<Seeds> {
  const seeds = await seedQuery(api.posts.get, { postId });
  const post = seeds[seedKey(api.posts.get, { postId })] as PostView | null | undefined;
  if (!post) return seeds;
  const more = await Promise.all([
    seedPage(api.posts.replies, { postId: post._id }, REPLIES_PAGE),
    !post.isReply && post.threadCount > 0 ? seedQuery(api.posts.thread, { postId: post._id }) : {},
    post.isReply ? seedQuery(api.posts.ancestors, { postId: post._id }) : {},
  ]);
  return Object.assign(seeds, ...more);
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  try {
    const post = await fetchQuery(api.posts.get, { postId: id });
    if (!post || post.removed) return { title: "Post not found" };
    const who = post.author ? `@${post.author.login}` : "OpenHub";
    const source = post.sources[0];
    const about = source ? ` on ${source.owner}/${source.repo}` : "";
    return {
      title: `${who}${about}`,
      description: post.body.slice(0, 200),
    };
  } catch {
    return { title: "Post" };
  }
}

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Seeded seeds={postSeeds(id)}>
      <PostDetail postId={id} />
    </Seeded>
  );
}
