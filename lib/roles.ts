/*
 * Maintainer badges (F47): who an author is to the repository a post is
 * about. Shared by Next.js and Convex, so nothing here touches a runtime.
 */

export type RepoRole = "owner" | "member" | "contributor";

const DAY = 24 * 60 * 60 * 1000;
/** A role is checked again once it is this old. */
export const ROLE_REFRESH_MS = 7 * DAY;
/** After GitHub fails to answer, the next post (or the daily run) tries again this much later. */
export const ROLE_RETRY_MS = 60 * 60 * 1000;
/** "Top contributors": GitHub's first page of contributors, ordered by commits. */
export const TOP_CONTRIBUTORS = 30;
/** Roles re-checked per daily run (at most three GitHub calls each). */
export const ROLE_REFRESH_BATCH = 60;

/** What GitHub said, as far as the decision needs it. */
export type RoleFacts = {
  /** The person's GitHub account id (`users.githubId`). */
  githubId: string;
  repoPrivate: boolean;
  repoOwnerId: string;
  repoOwnerType: "User" | "Organization" | string;
  /** Whether they are a public member of the owning organization; null when not asked. */
  publicMember: boolean | null;
  /** The ids of the repository's top contributors; null when not asked. */
  contributorIds: string[] | null;
};

/**
 * The strongest role GitHub shows: they own the repository, are a public
 * member of the organization that owns it, or are among its top
 * contributors. Private repositories get no role.
 */
export function decideRole(f: RoleFacts): RepoRole | null {
  if (f.repoPrivate) return null;
  if (f.repoOwnerId === f.githubId) return "owner";
  if (f.repoOwnerType === "Organization" && f.publicMember) return "member";
  if (f.contributorIds?.includes(f.githubId)) return "contributor";
  return null;
}

/** The badge's label, for its tooltip and screen readers. */
export function roleLabel(role: RepoRole, repo: string): string {
  if (role === "owner") return `Maintainer of ${repo}`;
  if (role === "member") {
    const org = repo.includes("/") ? repo.split("/")[0] : "its organization";
    return `Maintainer of ${repo}, as a member of ${org}`;
  }
  return `Top contributor to ${repo}`;
}
