import type { Metadata } from "next";
import { ProfilePage as Profile } from "@/components/people/profile-page";

export async function generateMetadata({ params }: { params: Promise<{ login: string }> }): Promise<Metadata> {
  return { title: `Collections by @${decodeURIComponent((await params).login)}` };
}

export default async function Page({ params }: { params: Promise<{ login: string }> }) {
  const { login } = await params;
  return <Profile login={decodeURIComponent(login)} tab="collections" />;
}
