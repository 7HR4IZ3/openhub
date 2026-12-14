"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { CheckIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { ChevronDownIcon } from "@/components/ui/action-icons";
import { CHIP, CHIP_OFF, CHIP_ON } from "@/components/ui/chips";
import { MENU_CONTENT, MENU_ITEM } from "@/components/ui/menu";
import { cn } from "@/lib/utils";

/** A filter chip that opens a menu of links, one per choice; the chosen one is ticked. */
export function ChipPicker({
  label,
  active,
  trigger,
  options,
}: {
  label: string;
  active: boolean;
  trigger: React.ReactNode;
  options: { key: string; label: string; href: string; on: boolean }[];
}) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger aria-label={label} className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}>
        {trigger}
        <ChevronDownIcon className="size-3.5 opacity-70" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          className={cn(
            MENU_CONTENT,
            "max-h-[min(360px,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto",
          )}
        >
          {options.map((o) => (
            <Menu.Item key={o.key} asChild className={cn(MENU_ITEM, o.on && "text-accent")}>
              <Link href={o.href} replace scroll={false}>
                <span className="flex-1">{o.label}</span>
                {o.on && <CheckIcon />}
              </Link>
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
