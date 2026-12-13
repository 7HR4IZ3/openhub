import type { Metadata } from "next";
import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { ProfilePage as Profile } from "@/components/people/profile-page";
import { cardText } from "@/lib/og";

export async function generateMetadata({ params }: { params: Promise<{ login: string }> }): Promise<Metadata> {
  const login = decodeURIComponent((await params).login);
  const profile = await fetchQuery(api.users.profile, { login }).catch(() => null);
  if (!profile) return { title: `@${login}` };
  const who = profile.user.name ? `${profile.user.name} (@${profile.user.login})` : `@${profile.user.login}`;
  return {
    title: who,
    description: profile.bio ? cardText(profile.bio, 200) : `Posts by @${profile.user.login} on OpenHub.`,
    alternates: {
      types: { "application/rss+xml": [{ url: `/rss/u/${profile.user.login}`, title: `${who} on OpenHub` }] },
    },
  };
}

export default async function ProfilePage({ params }: { params: Promise<{ login: string }> }) {
  const { login } = await params;
  return <Profile login={decodeURIComponent(login)} />;
}
