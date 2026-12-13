import type { Metadata } from "next";
import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { PostDetail } from "@/components/posts/post-detail";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  try {
    const post = await fetchQuery(api.posts.get, { postId: id });
    if (!post) return { title: "Post not found" };
    const who = post.author ? `@${post.author.login}` : "OpenHub";
    const about = post.source ? ` on ${post.source.owner}/${post.source.repo}` : "";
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
  return <PostDetail postId={id} />;
}
