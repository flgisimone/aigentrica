// The ways to «Add project» outside the Workspace's sidebar (F177, RQ2): the selector, the empty registry, a missing folder.
import { FolderPlusIcon } from "lucide-react";
import { usePanelContext } from "@/components/panel-context";
import { buttonVariants } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { href } from "@/lib/route";
import { cn } from "@/lib/utils";

/** Only where the registry can be read (F151-01 §1: without it the notice says what to do). */
export function AddProjectLink({ variant = "outline", className, onOpen }: { variant?: "default" | "outline" | "ghost"; className?: string; onOpen?: () => void }) {
  const { panel } = usePanelContext();
  if (panel?.registry !== "ok") return null;
  return (
    <a data-slot="button" href={href("workspace", "add")} onClick={onOpen} className={cn(buttonVariants({ variant, size: "sm" }), "no-underline!", className)}>
      <FolderPlusIcon aria-hidden />
      {t.addProject.button}
    </a>
  );
}
