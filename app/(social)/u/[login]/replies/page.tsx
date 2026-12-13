import type { Metadata } from "next";
import { ProfileView } from "@/components/posts/profile-view";

export async function generateMetadata({ params }: { params: Promise<{ login: string }> }): Promise<Metadata> {
  return { title: `Replies by @${decodeURIComponent((await params).login)}` };
}

export default async function Page({ params }: { params: Promise<{ login: string }> }) {
  const { login } = await params;
  return <ProfileView login={decodeURIComponent(login)} tab="replies" />;
}
