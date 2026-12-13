import { Suspense } from "react";
import { Seeded } from "@/components/data/seeded";
import { TagChips } from "@/components/discovery/tags";
import { ProfileView, type ProfileTab } from "@/components/posts/profile-view";
import { api } from "@/convex/_generated/api";
import { getUserLanguages } from "@/lib/github";
import { seedPage, seedQuery } from "@/lib/seed";
import { POST_LIST_PAGE, seedKey, type Seeds } from "@/lib/seed-key";

/** The profile and the first page of the open tab, loaded as the reader. */
async function profileSeeds(login: string, tab: ProfileTab | undefined): Promise<Seeds> {
  const seeds = await seedQuery(api.users.profile, { login });
  const profile = seeds[seedKey(api.users.profile, { login })] as { user: { _id: string } } | null | undefined;
  if (!profile) return seeds;
  const authorId = profile.user._id as never;
  const list =
    tab === undefined || tab === "posts"
      ? await seedPage(api.posts.byAuthor, { authorId }, POST_LIST_PAGE)
      : tab === "replies"
        ? await seedPage(api.posts.repliesByAuthor, { authorId }, POST_LIST_PAGE)
        : {};
  return { ...seeds, ...list };
}

/**
 * A profile page: the client view, preloaded on the server with the
 * profile and its first posts, and the person's top languages from GitHub
 * filled in once GitHub answers (never from the browser).
 */
export function ProfilePage({ login, tab }: { login: string; tab?: ProfileTab }) {
  return (
    <Seeded seeds={profileSeeds(login, tab)}>
      <ProfileView
        login={login}
        tab={tab}
        languages={
          <Suspense fallback={null}>
            <ProfileLanguages login={login} />
          </Suspense>
        }
      />
    </Seeded>
  );
}

export async function ProfileLanguages({ login }: { login: string }) {
  const tags = await getUserLanguages(login);
  return <TagChips tags={tags} label="Top languages on GitHub" className="mt-3" />;
}
