// F161-07: with a «New project» being prepared, «All projects» and every project's Dev Room lead back to its steps.
import { usePreparation, resuming } from "@/lib/preparation";
import { t } from "@/lib/i18n";
import { newProjectHref } from "@/lib/route";
import { cn } from "@/lib/utils";

export function ResumeNewProject({ className }: { className?: string }) {
  const { form } = usePreparation();
  if (!form) return null;
  return (
    <p className={cn("flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-body-sm", className)}>
      <span className="min-w-0 wrap-anywhere">{t.steps.preparing(form.name)}</span>
      <a href={newProjectHref()} onClick={resuming} className="inline-flex min-h-6 items-center underline underline-offset-3">
        {t.steps.resume}
      </a>
    </p>
  );
}
