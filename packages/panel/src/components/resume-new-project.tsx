// F161-07, F177-06: with a project begun and not finished, «All projects» and every project's Dev Room lead back to it.
import { usePanelContext } from "@/components/panel-context";
import { begunName, begunTab, useDraft } from "@/lib/add-draft";
import { t } from "@/lib/i18n";
import { href } from "@/lib/route";
import { cn } from "@/lib/utils";

export function ResumeNewProject({ className }: { className?: string }) {
  const draft = useDraft();
  const { adding } = usePanelContext();
  const name = begunName(draft);
  if (!name || adding) return null;
  return (
    <p className={cn("flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-body-sm", className)}>
      <span className="min-w-0 wrap-anywhere">{t.addSteps.resume(name)}</span>
      <a href={href("workspace", "add", { tab: begunTab(draft) })} className="inline-flex min-h-6 items-center underline underline-offset-3">
        {t.steps.resume}
      </a>
    </p>
  );
}
