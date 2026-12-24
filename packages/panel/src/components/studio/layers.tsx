// The left column of the Prototypes studio: the design projects, then the tree of routes with their device versions.
import { Fragment, useId, useState, type KeyboardEvent, type ReactNode } from "react";
import type { DesignView, RevisionState, RouteGroup } from "../../../../mcp/src/design.ts";
import { deviceName, ICON, ProjectBadge, S, StateBadge } from "@/components/studio/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LayoutTemplateIcon } from "lucide-react";
import { t } from "@/lib/i18n";
import { studioLink } from "@/lib/route";
import { currentRevision, stateOf, type Device, type Version } from "@/lib/studio";
import { cn } from "@/lib/utils";

/** Projects, then the tree of routes and versions (F131-A11Y-01: role tree, arrows, Enter). */
export function Layers({
  list,
  project,
  selected,
  onPick,
  onReview,
  section,
}: {
  list: DesignView[];
  project: DesignView | undefined;
  selected: Version | undefined;
  onPick: (v: Version) => void;
  /** F153-14: in the Dev Room a revision waiting opens the full-window studio on it. */
  onReview?: ((v: Pick<Version, "id" | "device">, n: number) => void) | undefined;
  /** F154-04: in the Dev Room, under the «Projects» section's own title; choosing a project shows its prototypes. */
  section?: boolean;
}) {
  const base = useId();
  const groups = project && "design" in project ? project.routes : [];
  const keyOf = (g: number, id?: string) => (id === undefined ? `${base}g${g}` : `${base}v${id}`);
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set());
  // The visible items in order, each with its parent, for the arrows.
  const order: { key: string; parent?: string; group: number; version?: RouteGroup["versions"][number] }[] = [];
  groups.forEach((g, i) => {
    if (g.route === null) order.push({ key: keyOf(i, g.versions[0]!.id), group: i, version: g.versions[0]! });
    else {
      order.push({ key: keyOf(i), group: i });
      if (!collapsed.has(i)) for (const v of g.versions) order.push({ key: keyOf(i, v.id), parent: keyOf(i), group: i, version: v });
    }
  });
  const selectedKey = selected && keyOf(groups.indexOf(selected.group), selected.id);
  const [focusKey, setFocusKey] = useState<string | undefined>(undefined);
  const current = order.find((o) => o.key === focusKey) ?? order.find((o) => o.key === selectedKey) ?? order[0];

  const pickItem = (item: (typeof order)[number]) => {
    const g = groups[item.group]!;
    const version = item.version ?? g.versions[0]!;
    onPick({ ...version, group: g });
  };
  const move = (key: string | undefined) => {
    if (!key) return;
    setFocusKey(key);
    document.getElementById(key)?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!current) return;
    const i = order.indexOf(current);
    const isParent = !current.version;
    const actions: Record<string, () => void> = {
      ArrowDown: () => move(order[i + 1]?.key),
      ArrowUp: () => move(order[i - 1]?.key),
      Home: () => move(order[0]?.key),
      End: () => move(order.at(-1)?.key),
      ArrowRight: () => {
        if (!isParent) return;
        if (collapsed.has(current.group)) setCollapsed(new Set([...collapsed].filter((g) => g !== current.group)));
        else move(order[i + 1]?.key);
      },
      ArrowLeft: () => {
        if (current.parent) move(current.parent);
        else if (isParent) setCollapsed(new Set([...collapsed, current.group]));
      },
      Enter: () => pickItem(current),
      " ": () => pickItem(current),
    };
    const action = actions[e.key];
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    action();
  };

  const row = (item: (typeof order)[number], content: ReactNode, isSelected: boolean) => (
    <div
      onClick={() => {
        setFocusKey(item.key);
        pickItem(item);
      }}
      className={cn(
        "relative flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-body-sm hover:bg-muted max-lg:h-10",
        isSelected && "bg-accent before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:rounded-full before:bg-primary",
      )}
    >
      {content}
    </div>
  );
  const firstOffPlan = groups.findIndex((g) => !g.planned);
  const view = project && "design" in project ? project : undefined;

  return (
    <div className="flex flex-col gap-4 p-3">
      <nav aria-labelledby={`${base}projects`} className="flex flex-col gap-1">
        <p id={`${base}projects`} className={cn("eyebrow px-2", section && "sr-only")}>
          {t.design.projects}
        </p>
        {list.map((v) => (
          <a
            key={v.id}
            href={studioLink({ design: v.id, ...(section ? { canvas: "prototype" } : {}) })}
            aria-current={v === project ? "true" : undefined}
            className="flex min-h-8 items-center justify-between gap-2 rounded-md px-2 py-1 text-body-sm no-underline outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current]:bg-accent aria-[current]:font-medium max-lg:min-h-10"
          >
            <span className="truncate">{"design" in v ? v.design.name : v.id}</span>
            {"design" in v ? <ProjectBadge view={v} /> : <Badge variant="outline">{t.design.invalidShort}</Badge>}
          </a>
        ))}
      </nav>
      {view && groups.length > 0 && (
        <div className="flex flex-col gap-1">
          <p id={`${base}tree`} className="eyebrow px-2">
            {t.design.screens}
          </p>
          <ul role="tree" aria-labelledby={`${base}tree`} onKeyDown={onKeyDown} className="flex flex-col gap-0.5">
            {groups.map((g, i) => {
              const offPlan = !g.planned;
              const label = offPlan ? (
                <li role="none" aria-hidden className="eyebrow mt-3 px-2">
                  {S.offPlanGroup}
                </li>
              ) : null;
              const offPlanName = offPlan ? <span className="sr-only">, {S.offPlanGroup}</span> : null;
              if (g.route === null) {
                const v = g.versions[0]!;
                const item = order.find((o) => o.key === keyOf(i, v.id))!;
                const screen = view.design.screens[v.id];
                return (
                  <Fragment key={item.key}>
                  {i === firstOffPlan && label}
                    <li id={item.key} role="treeitem" aria-level={1} aria-selected={item.key === selectedKey} tabIndex={item === current ? 0 : -1} onFocus={() => setFocusKey(item.key)} className="outline-none [&:focus-visible>div]:ring-3 [&:focus-visible>div]:ring-ring/50">
                      {row(
                        item,
                        <VersionRow
                          device={v.device}
                          name={screen?.name ?? v.id}
                          n={screen && currentRevision(screen)?.n}
                          state={stateOf(view, v.id)}
                          extra={offPlanName}
                          onReview={onReview && ((n) => onReview(v, n))}
                        />,
                        item.key === selectedKey,
                      )}
                    </li>
                  </Fragment>
                );
              }
              const parent = order.find((o) => o.key === keyOf(i))!;
              const open = !collapsed.has(i);
              return (
                <Fragment key={parent.key}>
                  {i === firstOffPlan && label}
                  <li id={parent.key} role="treeitem" aria-level={1} aria-expanded={open} aria-selected={false} tabIndex={parent === current ? 0 : -1} onFocus={(e) => e.target === e.currentTarget && setFocusKey(parent.key)} className="outline-none [&:focus-visible>div]:ring-3 [&:focus-visible>div]:ring-ring/50">
                    {row(
                      parent,
                      <>
                        <span className="min-w-0 flex-1 truncate font-mono">{g.route}</span>
                        {offPlanName}
                        <StateBadge state={stateOf(view, g.versions[0]!.id)} />
                      </>,
                      false,
                    )}
                    {open && (
                      <ul role="group" className="flex flex-col gap-0.5 pl-4">
                        {g.versions.map((v) => {
                          const key = keyOf(i, v.id);
                          const item = order.find((o) => o.key === key)!;
                          const screen = view.design.screens[v.id];
                          return (
                            <li key={key} id={key} role="treeitem" aria-level={2} aria-selected={key === selectedKey} tabIndex={item === current ? 0 : -1} onFocus={(e) => (e.stopPropagation(), setFocusKey(key))} className="outline-none [&:focus-visible>div]:ring-3 [&:focus-visible>div]:ring-ring/50">
                              {row(
                                item,
                                <VersionRow
                                  device={v.device}
                                  name={deviceName(v.device)}
                                  label={`${screen?.name ?? v.id}, ${deviceName(v.device)}`}
                                  n={screen && currentRevision(screen)?.n}
                                  state={stateOf(view, v.id)}
                                  onReview={onReview && ((n) => onReview(v, n))}
                                />,
                                key === selectedKey,
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                </Fragment>
              );
            })}
          </ul>
          {view.design.ignored?.length ? <p className="px-2 pt-2 text-body-sm text-muted-foreground">{t.design.ignored(view.design.ignored.length)}</p> : null}
        </div>
      )}
    </div>
  );
}

/**
 * `onReview` (F153-14): a revision in review gets a button to the full-window studio. Inside a tree item it is out of the
 * Tab order: from the keyboard the row selects the same revision and the bar's «Design Studio» opens it.
 */
function VersionRow({
  device,
  name,
  label = name,
  n,
  state,
  extra,
  onReview,
}: {
  device: Device;
  name: string;
  label?: string;
  n: number | undefined;
  state: RevisionState | "toDo";
  extra?: ReactNode;
  onReview?: ((n: number) => void) | undefined;
}) {
  const Icon = ICON[device];
  return (
    <>
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">
        {name}
        {extra}
      </span>
      {n !== undefined && <span className="font-mono text-label-sm text-muted-foreground">R{n}</span>}
      <StateBadge state={state} />
      {onReview && n !== undefined && state === "in_review" && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                tabIndex={-1}
                aria-label={t.devroom.reviewIn(n, label)}
                onClick={(e) => {
                  e.stopPropagation();
                  onReview(n);
                }}
              />
            }
          >
            <LayoutTemplateIcon aria-hidden className="text-warn" />
          </TooltipTrigger>
          <TooltipContent>{t.devroom.reviewIn(n, label)}</TooltipContent>
        </Tooltip>
      )}
    </>
  );
}
