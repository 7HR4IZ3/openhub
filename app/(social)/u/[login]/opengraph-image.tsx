import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { OG_SIZE, OG_TYPE, PlainCardImage, ProfileCardImage, renderCard } from "@/lib/og";

export const alt = "A profile on OpenHub";
export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const dynamic = "force-dynamic";

export default async function Image({ params }: { params: Promise<{ login: string }> }) {
  const login = decodeURIComponent((await params).login);
  const profile = await fetchQuery(api.users.profile, { login }).catch(() => null);
  if (!profile) return renderCard(<PlainCardImage />);
  return renderCard(
    <ProfileCardImage
      name={profile.user.name}
      login={profile.user.login}
      bio={profile.bio}
      followers={profile.followerCount}
      following={profile.followingCount}
    />,
  );
}
