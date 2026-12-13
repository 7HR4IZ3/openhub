"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  CircleBackslashIcon,
  DotsHorizontalIcon,
  ExclamationTriangleIcon,
  SpeakerLoudIcon,
  SpeakerOffIcon,
} from "@radix-ui/react-icons";
import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ReportDialog } from "@/components/moderation/report-dialog";
import { blockQuestion } from "@/components/posts/block-question";
import type { DeferredProps } from "@/components/ui/deferred-menu";
import { MENU_CONTENT, MENU_ITEM, PROFILE_MENU_TRIGGER } from "@/components/ui/menu";
import { cn } from "@/lib/utils";

/**
 * The "…" on someone else's profile: mute or unmute, block or unblock,
 * report. Loaded when its button is first reached for (`DeferredMenu`).
 */
export default function ProfileMenu({
  userId,
  login,
  muted,
  blocked,
  openedAt,
}: {
  userId: Id<"users">;
  login: string;
  muted: boolean;
  blocked: boolean;
} & DeferredProps) {
  const muteUser = useMutation(api.privacy.muteUser);
  const block = useMutation(api.privacy.block);
  const unblock = useMutation(api.privacy.unblock);
  const [reporting, setReporting] = useState(false);
  const toDialog = useRef(false);
  return (
    <>
      <Menu.Root defaultOpen={openedAt !== null}>
        <Menu.Trigger className={PROFILE_MENU_TRIGGER} aria-label={`More for @${login}`}>
          <DotsHorizontalIcon />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            align="end"
            sideOffset={4}
            className={MENU_CONTENT}
            onCloseAutoFocus={(e) => {
              if (toDialog.current) e.preventDefault();
              toDialog.current = false;
            }}
          >
            <Menu.Item onSelect={() => void muteUser({ userId, muted: !muted })} className={MENU_ITEM}>
              {muted ? <SpeakerLoudIcon /> : <SpeakerOffIcon />} {muted ? "Unmute" : "Mute"} @{login}
            </Menu.Item>
            <Menu.Item
              onSelect={async () => {
                if (blocked) await unblock({ userId });
                else if (window.confirm(blockQuestion(login))) await block({ userId });
              }}
              className={cn(MENU_ITEM, !blocked && "text-danger")}
            >
              <CircleBackslashIcon /> {blocked ? "Unblock" : "Block"} @{login}
            </Menu.Item>
            <Menu.Item
              onSelect={() => {
                toDialog.current = true;
                setReporting(true);
              }}
              className={cn(MENU_ITEM, "text-danger")}
            >
              <ExclamationTriangleIcon /> Report @{login}
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <ReportDialog
        target={{ kind: "user", id: userId }}
        subject={`@${login}`}
        open={reporting}
        onClose={() => setReporting(false)}
      />
    </>
  );
}
