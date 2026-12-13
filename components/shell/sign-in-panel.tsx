"use client";

import { useOauth, useSignInWithGithub } from "@convex-dev/auth/methods/github/react";
import { GitHubLogoIcon } from "@radix-ui/react-icons";
import { useAction, useConvexAuth } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";

function safeNext(next: string | null): string {
  // Only same-site paths; never an absolute or protocol-relative URL.
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export function SignInPanel({ next }: { next: string | null }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { signIn } = useSignInWithGithub(api.auth);
  const { flowError } = useOauth();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = safeNext(next);

  const startConnect = useAction(api.githubTokens.startConnect);
  const leaving = useRef(false);

  useEffect(() => {
    if (!isAuthenticated || leaving.current) return;
    leaving.current = true;
    // Once signed in, pass through GitHub once more to keep your own token
    // (convex/githubTokens.ts). GitHub has already approved the same scopes,
    // so it comes straight back. Without it, or if anything fails, go on.
    const back = new URL(target, window.location.origin).toString();
    startConnect({ redirectTo: back, onlyIfMissing: true })
      .then((url) => (url ? window.location.assign(url) : router.replace(target)))
      .catch(() => router.replace(target));
  }, [isAuthenticated, router, target, startConnect]);

  const shownError = error ?? (flowError ? "GitHub sign-in didn't complete. Try again." : null);

  return (
    <div className="w-full max-w-sm">
      <Button
        size="lg"
        className="w-full"
        disabled={pending || isLoading || isAuthenticated}
        onClick={async () => {
          setPending(true);
          setError(null);
          const result = await signIn({ redirectTo: new URL(target, window.location.origin).toString() });
          if (result.status === "error") {
            setError("Couldn't start GitHub sign-in. Try again.");
            setPending(false);
          }
        }}
      >
        <GitHubLogoIcon />
        {isAuthenticated ? "Signed in" : pending ? "Opening GitHub…" : "Continue with GitHub"}
      </Button>
      {shownError && (
        <p role="alert" className="mt-3 text-center text-sm text-danger">
          {shownError}
        </p>
      )}
    </div>
  );
}
