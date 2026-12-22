// «Migration» in System (F150-08): the registered projects that still have what versions before F150 left (the entry in
// .mcp.json, the local scope in ~/.claude.json, a Stop hook with npx and a version), as `aigentrica-mcp migrate` shows
// them. «Migrate» opens the preview; nothing is written without the confirmation, and a file tracked by git only with
// its own checkbox, off by default (the user's choice, 2026-12-22). The server writes only if the files are still the
// ones of the preview (fingerprint), else it answers 409 and the page reads them again.
import { LoaderIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { getJson, post } from "@/lib/api";
import { t } from "@/lib/i18n";
import { isTracked, itemText as itemLine, resultText, type MigrationProject, type MigrationItem, type MigrationResult, type Migrations } from "@/lib/migrate";

const itemText = (item: MigrationItem) => itemLine(item, t);

function Preview({ project, tracked, onTracked }: { project: MigrationProject; tracked: boolean; onTracked: (v: boolean) => void }) {
  const m = t.migrate;
  const anyTracked = project.items.some(isTracked);
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex list-disc flex-col gap-1 pl-5 text-body-md">
        {project.items.map((item, i) => (
          <li key={i} className="break-words">
            {itemText(item)}
            {isTracked(item) && <span className="text-warn"> {m.trackedMark}</span>}
          </li>
        ))}
        {project.lang && <li>{project.register ? m.langRegister(project.lang) : m.lang(project.lang)}</li>}
      </ul>
      {anyTracked && (
        <Field orientation="horizontal" className="items-start gap-3 rounded-md border border-warn/40 bg-warn/5 p-3">
          <Checkbox id={`tracked-${project.id}`} checked={tracked} onCheckedChange={(v) => onTracked(v === true)} aria-describedby={`tracked-${project.id}-hint`} />
          <FieldContent>
            <FieldLabel htmlFor={`tracked-${project.id}`}>{m.trackedLabel}</FieldLabel>
            <FieldDescription id={`tracked-${project.id}-hint`}>{m.trackedHint}</FieldDescription>
          </FieldContent>
        </Field>
      )}
    </div>
  );
}

function MigrateButton({ project, onDone }: { project: MigrationProject; onDone: () => void }) {
  const m = t.migrate;
  const [open, setOpen] = useState(false);
  const [tracked, setTracked] = useState(false);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    setWriting(true);
    setError(null);
    const reply = await post("/api/migrate", { project: project.id, fingerprint: project.fingerprint, tracked });
    setWriting(false);
    const result = reply.json as MigrationResult | null;
    if (reply.status === 200 && result) {
      setOpen(false);
      toast(`${project.name}: ${resultText(result, t)}`);
      onDone();
    } else if (reply.status === 409) {
      setError(reply.text || m.changed);
      onDone();
    } else setError(reply.text || t.noResponse);
  };
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setTracked(false);
          setError(null);
          setOpen(true);
        }}
      >
        {m.button}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{m.title(project.name)}</DialogTitle>
            <DialogDescription>{m.what}</DialogDescription>
          </DialogHeader>
          <Preview project={project} tracked={tracked} onTracked={setTracked} />
          {error && (
            <p role="alert" className="text-body-md text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" autoFocus onClick={() => setOpen(false)}>
              {t.cancel}
            </Button>
            <Button onClick={() => void confirm()} disabled={writing}>
              {writing && <LoaderIcon aria-hidden className="animate-spin" />}
              {writing ? m.writing : m.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The card: hidden when nothing is left to migrate, so a computer set up after F150 never sees it. */
export function MigrationCard() {
  const m = t.migrate;
  const [data, setData] = useState<Migrations | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    void getJson<Migrations>("/api/migrate").then(setData);
  }, [round]);
  if (!data || data.projects.length === 0) return null;
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>
          <h2 className="text-headline-md font-semibold">{m.head}</h2>
        </CardTitle>
        <CardDescription>{m.hint}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!data.user && (
          <p role="status" className="text-body-md text-warn">
            {m.noUser.split("`").map((part, i) => (i % 2 ? <code key={i} className="font-mono">{part}</code> : part))}
          </p>
        )}
        <ul className="flex flex-col divide-y">
          {data.projects.map((project) => (
            <li key={project.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-title-md font-medium">{project.name}</span>
                <span className="text-body-sm text-muted-foreground">{project.items.map(itemText).join(" · ")}</span>
              </div>
              {data.user && <MigrateButton project={project} onDone={() => setRound((n) => n + 1)} />}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
