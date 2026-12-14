import { fetchQuery } from "convex/nextjs";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { GitHubErrorNote } from "@/components/discovery/github-error";
import { Avatar } from "@/components/ui/avatar";
import { CHIP } from "@/components/ui/chips";
import { getPublicMembers, type GitHubOwner } from "@/lib/github";
import { OWNER_MAX_PAGES, ownerParamString, ownerUrl, type OwnerParams } from "@/lib/owners";
import { cn } from "@/lib/utils";

/**
 * An organization's People tab (F53): its public members, each linking to
 * their own GitHub page here, marked when they're on OpenHub.
 */
export async function OwnerPeople({ owner, params }: { owner: GitHubOwner; params: OwnerParams }) {
  let list;
  try {
    list = await getPublicMembers(owner.login, params.page);
  } catch (e) {
    return <GitHubErrorNote error={e} />;
  }
  if (list.members.length === 0) {
    return (
      <p className="mx-auto max-w-[44ch] px-6 py-14 text-center text-[15px] text-ink-2">
        {owner.name ?? owner.login} has no public members. Members choose whether GitHub shows them.
      </p>
    );
  }
  const joined = new Set(
    await fetchQuery(api.users.joined, { logins: list.members.map((m) => m.login) }).catch(() => []),
  );
  return (
    <section aria-label="People">
      <ul className="divide-y divide-line border-b border-line">
        {list.members.map((m) => (
          <li key={m.login} className="flex items-center gap-3 px-4 py-3">
            <Link href={ownerUrl(m.login)} className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar src={m.avatarUrl} name={m.login} size={40} />
              <span className="truncate text-[15px] font-semibold hover:underline">{m.login}</span>
            </Link>
            {joined.has(m.login.toLowerCase()) && (
              <Link
                href={`/u/${m.login}`}
                className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-[12px] font-medium text-accent hover:bg-accent-soft/70"
              >
                On OpenHub
              </Link>
            )}
          </li>
        ))}
      </ul>
      {list.more && params.page < OWNER_MAX_PAGES && (
        <div className="flex justify-center px-4 py-5">
          <Link
            href={`${ownerUrl(owner.login)}${ownerParamString({ tab: "people", page: params.page + 1 })}`}
            replace
            scroll={false}
            className={cn(CHIP, "h-9 border-line-strong px-4 font-medium text-ink hover:bg-sunken")}
          >
            Show more
          </Link>
        </div>
      )}
    </section>
  );
}
