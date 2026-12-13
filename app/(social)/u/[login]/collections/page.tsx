import type { Metadata } from "next";
import { FollowsView } from "@/components/people/follows-view";

export async function generateMetadata({ params }: { params: Promise<{ login: string }> }): Promise<Metadata> {
  return { title: `Collections by @${decodeURIComponent((await params).login)}` };
}

export default async function Page({ params }: { params: Promise<{ login: string }> }) {
  const { login } = await params;
  return <FollowsView login={decodeURIComponent(login)} which="collections" />;
}
