import type { Metadata } from "next";
import { FollowsView } from "@/components/people/follows-view";

export async function generateMetadata({ params }: { params: Promise<{ login: string }> }): Promise<Metadata> {
  return { title: `Repositories @${decodeURIComponent((await params).login)} follows` };
}

export default async function Page({ params }: { params: Promise<{ login: string }> }) {
  const { login } = await params;
  return <FollowsView login={decodeURIComponent(login)} which="repos" />;
}
