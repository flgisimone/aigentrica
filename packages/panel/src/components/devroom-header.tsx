// The Dev Room's own part of the page's top bar (F177, RQ7; f177-design.md §3): one header alone, with where the project's app
// runs beside the page's name and, on the right, «See the last view» and «Design Studio». The bar's other tools are in the
// sidebar meanwhile (shell.tsx, DevRoomTools).
import { usePanelContext } from "@/components/panel-context";
import { AppAddress } from "@/components/studio/app-address";
import { StudioButton } from "@/components/studio/bar";
import { LastViewButton } from "@/components/studio/last-view-button";
import { useApp } from "@/hooks/use-app";

export function DevRoomHeader() {
  const { project } = usePanelContext();
  const app = useApp(project);
  return (
    <>
      <AppAddress key={project} app={app} />
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <LastViewButton />
        <StudioButton />
      </div>
    </>
  );
}
