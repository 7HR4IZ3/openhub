"use client";

import { CheckIcon, GitHubLogoIcon } from "@radix-ui/react-icons";
import { useAction } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { errorMessage } from "@/components/posts/composer";
import { Button } from "@/components/ui/button";

/**
 * Whether OpenHub keeps your own GitHub token, with a button to connect or
 * disconnect it. Shown on the privacy page when the deployment has it on.
 */
export function GitHubTokenPanel({ connected }: { connected: boolean }) {
  const startConnect = useAction(api.githubTokens.startConnect);
  const disconnect = useAction(api.githubTokens.disconnect);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setPending(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex items-center gap-3 border-b border-line px-4 py-3">
      <GitHubLogoIcon className="size-5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[15px] font-semibold">
          {connected ? (
            <>
              <CheckIcon className="text-accent" aria-hidden /> Connected
            </>
          ) : (
            "Not connected"
          )}
        </span>
        {error && (
          <span role="alert" className="block text-[13px] text-danger">
            {error}
          </span>
        )}
      </span>
      <Button
        variant="outline"
        size="sm"
        className="rounded-full"
        disabled={pending}
        onClick={() =>
          run(async () => {
            if (connected) return void (await disconnect({}));
            const url = await startConnect({ redirectTo: window.location.href });
            if (url) window.location.assign(url);
          })
        }
      >
        {connected ? "Disconnect" : "Connect"}
      </Button>
    </div>
  );
}
