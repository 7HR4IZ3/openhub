import { Cross2Icon } from "@radix-ui/react-icons";
import { CheckIcon } from "@/components/ui/action-icons";
import { Button } from "@/components/ui/button";

/** Cancel and save for an inline editor: an × and a solid check. */
export function EditActions({ onCancel, disabled }: { onCancel: () => void; disabled: boolean }) {
  return (
    <span className="flex items-center gap-1">
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="size-8"
        onClick={onCancel}
        aria-label="Cancel"
        title="Cancel"
      >
        <Cross2Icon />
      </Button>
      <Button type="submit" size="icon" className="size-8" disabled={disabled} aria-label="Save" title="Save">
        <CheckIcon className="size-4" active />
      </Button>
    </span>
  );
}
