import type { Metadata } from "next";
import { ProfileView } from "@/components/posts/profile-view";

export async function generateMetadata({ params }: { params: Promise<{ login: string }> }): Promise<Metadata> {
  return { title: `@${(await params).login}` };
}

export default async function ProfilePage({ params }: { params: Promise<{ login: string }> }) {
  const { login } = await params;
  return <ProfileView login={decodeURIComponent(login)} />;
}
