import { PanelBottomOpenIcon } from "lucide-react";
import { usePanelContext } from "@/components/panel-context";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { t } from "@/lib/i18n";
import { navigate, previewHref } from "@/lib/route";

/** «See the last view» (F177, RQ7), in the Dev Room's header beside «Design Studio»: what the studio last showed, from the bottom. Below 1024 px the icon alone, with its name in a tooltip. */
export function LastViewButton() {
  const { route } = usePanelContext();
  return (
    <Tooltip>
      <TooltipTrigger render={<Button id="preview-open" variant="outline" size="sm" onClick={() => navigate(previewHref(route))} />}>
        <PanelBottomOpenIcon aria-hidden data-icon="inline-start" />
        <span className="max-lg:sr-only">{t.app.lastView}</span>
      </TooltipTrigger>
      <TooltipContent>{t.app.lastView}</TooltipContent>
    </Tooltip>
  );
}
