// The address of the project's app (F154-04), since F177 (RQ7) in the header of the Dev Room and in the Design Studio's: where
// it runs, how it answers and «Connect» or «Change», which open the field. Writing changes nothing, only «Connect» does
// (A11Y-154-10); the panel takes port and path from it and builds the address itself (SEC-154-01).
import { PencilIcon, PlugIcon } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { parseAppAddress, type AppAddressProblem } from "../../../../mcp/src/app-frame.ts";
import { AppBadge, OpenApp, stateHelp, stateText } from "@/components/studio/app";
import { toast } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { App } from "@/hooks/use-app";
import { t } from "@/lib/i18n";
import { currentPrefs, PANEL_PORT, setPrefs } from "@/lib/prefs";

function AddressForm({ app, onDone }: { app: App; onDone: () => void }) {
  const id = useId();
  const saved = currentPrefs().apps[app.project];
  const [draft, setDraft] = useState(saved ? `${saved.https ? "https://" : ""}localhost:${saved.port}${saved.path === "/" ? "" : saved.path}` : "");
  const [problem, setProblem] = useState<AppAddressProblem | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const connect = (event: FormEvent) => {
    event.preventDefault();
    const read = parseAppAddress(draft, PANEL_PORT);
    if ("problem" in read) {
      setProblem(read.problem);
      field.current?.focus();
      return;
    }
    setPrefs({ apps: { ...currentPrefs().apps, [app.project]: read.address } });
    if (read.swapped) toast(t.app.swapped);
    app.recheck();
    onDone();
  };
  const disconnect = () => {
    setPrefs({ apps: Object.fromEntries(Object.entries(currentPrefs().apps).filter(([project]) => project !== app.project)) });
    onDone();
  };
  const help = problem ? t.app.problem[problem] : stateHelp(app);
  return (
    <form noValidate onSubmit={connect} className="flex flex-col gap-2.5">
      <Label htmlFor={`${id}-field`}>{t.app.field}</Label>
      <div className="flex gap-1.5">
        <Input
          ref={field}
          id={`${id}-field`}
          value={draft}
          placeholder={t.app.example}
          maxLength={2100}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={problem ? true : undefined}
          aria-describedby={`${id}-help ${id}-example`}
          className="h-8 min-w-0 flex-1 font-mono text-body-sm placeholder:font-sans"
          onChange={(e) => {
            setDraft(e.target.value);
            setProblem(null);
          }}
        />
        <Button type="submit">{t.app.connect}</Button>
      </div>
      {/* A placeholder goes at the first letter: the example stays in the field's description (A11Y-154-01). */}
      <span id={`${id}-example`} className="sr-only">
        {t.app.example}
      </span>
      <p id={`${id}-help`} role={problem ? "alert" : undefined} className={`text-body-sm empty:hidden ${problem ? "text-destructive" : "text-muted-foreground"}`}>
        {help}
      </p>
      {saved && (
        <div className="flex flex-wrap gap-1.5 border-t pt-2.5">
          <OpenApp url={app.url} />
          <Button variant="ghost" size="sm" onClick={app.recheck}>
            {t.app.recheck}
          </Button>
          <Button variant="ghost" size="sm" onClick={disconnect}>
            {t.app.disconnect}
          </Button>
        </div>
      )}
    </form>
  );
}

/** `compact`: a button alone, with address and state in its name, where the bar has no room for them; `short`: «Change» is an icon in a wider bar too, where more stands beside it. */
export function AppAddress({ app, compact = false, short = false }: { app: App; compact?: boolean; short?: boolean }) {
  const [open, setOpen] = useState(false);
  const Icon = app.address ? PencilIcon : PlugIcon;
  const action = app.address ? t.app.change : t.app.connect;
  const where = [app.label, stateText(app)].filter(Boolean).join(", ");
  return (
    <div className="flex min-w-0 items-center gap-2">
      {/* A11Y-154-03: said only when the state changes, not at every check. */}
      <p role="status" className="sr-only">
        {app.address && app.state ? t.app.announce(stateText(app)) : ""}
      </p>
      {!compact && app.address && (
        <>
          {/* On a phone the port alone, then neither: cut, the address says nothing. It is whole in the button's name. */}
          <span className="min-w-0 truncate font-mono text-body-sm max-[359px]:hidden" title={app.label}>
            <span className="max-[479px]:hidden">localhost</span>
            {app.label.replace("localhost", "")}
          </span>
          <AppBadge app={app} short />
        </>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger render={<Button variant={app.address && !compact ? "ghost" : "outline"} size="sm" className="shrink-0" aria-label={compact || app.address ? `${action}: ${app.address ? where : t.app.field}` : undefined} />}>
          <Icon aria-hidden />
          <span className={compact ? "sr-only" : app.address ? (short ? "@max-[78rem]:sr-only" : "@max-[54rem]:sr-only") : undefined}>{action}</span>
        </PopoverTrigger>
        <PopoverContent align="start" aria-label={t.app.field} className="w-80 max-w-[calc(100vw-1rem)]">
          <AddressForm app={app} onDone={() => setOpen(false)} />
        </PopoverContent>
      </Popover>
    </div>
  );
}
