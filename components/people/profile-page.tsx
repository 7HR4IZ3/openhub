import { Suspense } from "react";
import { TagChips } from "@/components/discovery/tags";
import { ProfileView, type ProfileTab } from "@/components/posts/profile-view";
import { getUserLanguages } from "@/lib/github";

/**
 * A profile page: the client view, with the person's top languages from
 * GitHub filled in on the server once GitHub answers (never from the browser).
 */
export function ProfilePage({ login, tab }: { login: string; tab?: ProfileTab }) {
  return (
    <ProfileView
      login={login}
      tab={tab}
      languages={
        <Suspense fallback={null}>
          <ProfileLanguages login={login} />
        </Suspense>
      }
    />
  );
}

export async function ProfileLanguages({ login }: { login: string }) {
  const tags = await getUserLanguages(login);
  return <TagChips tags={tags} label="Top languages on GitHub" className="mt-3" />;
}
