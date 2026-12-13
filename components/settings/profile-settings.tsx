"use client";

import { ChevronRightIcon, ExternalLinkIcon, GearIcon, GitHubLogoIcon, LockClosedIcon } from "@radix-ui/react-icons";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import type { PostView } from "@/convex/model";
import { errorMessage, Remaining } from "@/components/posts/composer";
import { useViewer } from "@/components/shell/account";
import { PageHeader } from "@/components/shell/page-header";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CheckIcon, CodeIcon, HeartIcon, LinkIcon, PinIcon } from "@/components/ui/action-icons";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { MAX_BIO, MAX_WEBSITE } from "@/lib/source";
import { cn } from "@/lib/utils";

const FIELD =
  "block w-full rounded-lg border border-line bg-surface px-3 text-[16px] transition-colors focus:border-line-strong focus:outline-none sm:text-[15px]";

type Draft = { bio: string; website: string; likesPublic: boolean; showLanguages: boolean };

/** `/settings/profile`: what your profile says and shows. */
export function ProfileSettings() {
  const { viewer, loading } = useViewer();
  const profile = useQuery(api.users.profile, viewer ? { login: viewer.login } : "skip");
  const back = viewer ? `/u/${encodeURIComponent(viewer.login)}` : "/";
  if (viewer && profile) {
    return (
      <ProfileForm
        key={profile.user._id}
        back={back}
        role={viewer.role}
        user={profile.user}
        pinned={profile.pinned}
        saved={{
          bio: profile.bio ?? "",
          website: profile.website?.replace(/^https:\/\//, "") ?? "",
          likesPublic: profile.likesPublic,
          showLanguages: profile.showLanguages,
        }}
      />
    );
  }
  return (
    <>
      <PageHeader title="Edit profile" back={back} />
      {(loading || (viewer && profile === undefined)) && (
        <div className="space-y-4 px-4 py-6">
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-lg" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      )}
    </>
  );
}

function ProfileForm({
  back,
  role,
  user,
  pinned,
  saved,
}: {
  back: string;
  role: "user" | "moderator" | "admin";
  user: { login: string; name: string | null; avatarUrl: string | null };
  pinned: PostView | null;
  saved: Draft;
}) {
  const update = useMutation(api.users.updateProfile);
  const [draft, setDraft] = useState<Draft>(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDone(false);
  };
  const dirty =
    draft.bio.trim() !== saved.bio ||
    draft.website.trim() !== saved.website ||
    draft.likesPublic !== saved.likesPublic ||
    draft.showLanguages !== saved.showLanguages;

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 2500);
    return () => clearTimeout(t);
  }, [done]);

  async function submit() {
    if (busy || !dirty) return;
    setBusy(true);
    setError(null);
    try {
      await update({
        bio: draft.bio,
        website: draft.website,
        likesPublic: draft.likesPublic,
        showLanguages: draft.showLanguages,
      });
      setDone(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Edit profile"
        back={back}
        actions={
          done && !dirty ? (
            <span role="status" className="flex h-8 items-center gap-1.5 px-2 text-[14px] font-medium text-accent">
              <CheckIcon className="size-4" /> Saved
            </span>
          ) : (
            <Button
              type="submit"
              form="profile-form"
              size="sm"
              className="rounded-full px-4"
              disabled={busy || !dirty || draft.bio.trim().length > MAX_BIO}
            >
              Save
            </Button>
          )
        }
      />
      <form
        id="profile-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit();
        }}
      >
        <section className="border-b border-line px-4 py-5">
          <div className="flex items-center gap-3.5">
            <Avatar src={user.avatarUrl} name={user.login} size={56} className="shrink-0" />
            <div className="min-w-0">
              <p className="truncate font-serif text-[20px] leading-tight font-semibold">{user.name ?? user.login}</p>
              <p className="truncate text-[14px] text-ink-3">@{user.login}</p>
            </div>
          </div>
          <p className="mt-4 flex gap-2.5 rounded-lg bg-sunken px-3 py-2.5 text-[13px] leading-snug text-ink-2">
            <GitHubLogoIcon className="mt-0.5 shrink-0" />
            <span>
              Your name, photo and @login come from GitHub and update when you sign in.{" "}
              <a
                href="https://github.com/settings/profile"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
              >
                Change on GitHub <ExternalLinkIcon className="size-3" />
              </a>
            </span>
          </p>
        </section>

        <Section title="About">
          <div className="flex items-baseline justify-between">
            <label htmlFor="profile-bio" className="text-[13px] font-medium text-ink-2">
              Bio
            </label>
            <Remaining length={draft.bio.trim().length} max={MAX_BIO} />
          </div>
          <textarea
            id="profile-bio"
            value={draft.bio}
            onChange={(e) => set({ bio: e.target.value.replace(/\s*\n\s*/g, " ") })}
            rows={3}
            placeholder="What do you like reading?"
            className={cn(FIELD, "mt-1.5 resize-none py-2.5 leading-snug")}
          />
          <label htmlFor="profile-site" className="mt-4 block text-[13px] font-medium text-ink-2">
            Website
          </label>
          <div className="relative mt-1.5">
            <LinkIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
            <input
              id="profile-site"
              value={draft.website}
              onChange={(e) => set({ website: e.target.value })}
              maxLength={MAX_WEBSITE}
              inputMode="url"
              autoComplete="url"
              placeholder="example.com"
              className={cn(FIELD, "h-11 pl-9")}
            />
          </div>
          {error && (
            <p role="alert" className="mt-2 text-[13px] text-danger">
              {error}
            </p>
          )}
        </Section>

        <Section title="On your profile">
          <ul className="-my-1 divide-y divide-line">
            <SwitchRow
              id="profile-likes"
              icon={<HeartIcon className="size-[18px]" />}
              title="Public likes"
              text="Anyone can open your Likes tab and see the posts you love. Off, only you can."
              checked={draft.likesPublic}
              onChange={(likesPublic) => set({ likesPublic })}
            />
            <SwitchRow
              id="profile-languages"
              icon={<CodeIcon className="size-[18px]" />}
              title="Top languages"
              text="The three languages your own public GitHub repositories use most, under your bio."
              checked={draft.showLanguages}
              onChange={(showLanguages) => set({ showLanguages })}
            />
          </ul>
        </Section>

        <Section title="Pinned post">
          {pinned ? (
            <PinnedRow post={pinned} />
          ) : (
            <p className="text-[14px] text-ink-3">
              Pin one of your posts from its “…” menu, and it leads your profile.
            </p>
          )}
        </Section>

        <Section title="Settings">
          <ul className="-my-1 divide-y divide-line">
            <LinkRow
              href="/settings/privacy"
              icon={<GearIcon />}
              title="Privacy"
              text="Blocked and muted accounts, repositories and words"
            />
            {role !== "user" && (
              <LinkRow
                href="/admin/reports"
                icon={<LockClosedIcon />}
                title="Moderation"
                text="Reports and the moderation log"
              />
            )}
          </ul>
        </Section>
      </form>
    </>
  );
}

function LinkRow({ href, icon, title, text }: { href: string; icon: ReactNode; title: string; text: string }) {
  return (
    <li>
      <Link href={href} className="group flex items-center gap-3 py-3">
        <span className="shrink-0 text-ink-3">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium group-hover:underline">{title}</span>
          <span className="block truncate text-[13px] text-ink-3">{text}</span>
        </span>
        <ChevronRightIcon className="shrink-0 text-ink-3" />
      </Link>
    </li>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-line px-4 py-5">
      <h2 className="mb-3 font-serif text-[17px] font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function SwitchRow({
  id,
  icon,
  title,
  text,
  checked,
  onChange,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  text: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <li className="flex items-start gap-3 py-3">
      <span className={cn("mt-0.5 shrink-0", checked ? "text-accent" : "text-ink-3")}>{icon}</span>
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="block text-[15px] font-medium">{title}</span>
        <span className="block text-[13px] leading-snug text-ink-3">{text}</span>
      </label>
      <Switch id={id} checked={checked} onChange={onChange} />
    </li>
  );
}

function PinnedRow({ post }: { post: PostView }) {
  const unpin = useMutation(api.users.pin);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-start gap-3 rounded-xl border border-line bg-surface p-3">
      <PinIcon className="mt-1 size-4 shrink-0 text-ink-3" />
      <Link href={`/posts/${post._id}`} className="min-w-0 flex-1 hover:underline">
        <p className="line-clamp-3 font-serif text-[16px] leading-snug">
          {plainText(post.body || post.sources[0]?.path || "A post")}
        </p>
      </Link>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="shrink-0 rounded-full"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void unpin({ postId: null }).finally(() => setBusy(false));
        }}
      >
        Unpin
      </Button>
    </div>
  );
}

/** Post text for a one-glance preview: inline code in mono, without its backticks. */
function plainText(body: string): ReactNode[] {
  return body.split(/`([^`\n]+)`/).map((part, i) =>
    i % 2 ? (
      <code key={i} className="rounded bg-sunken px-1 font-mono text-[0.85em]">
        {part}
      </code>
    ) : (
      part
    ),
  );
}
