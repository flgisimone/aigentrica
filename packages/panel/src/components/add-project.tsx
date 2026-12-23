// «Add project» (F151-06, F151-01 §1): one Dialog at the root of the page, opened from the selector, the Workspace, the
// empty registry and a missing folder. Two steps: the path written, checked by the server, then the real path it found,
// which is the only one registered (S151-05). The page never reads the disk: name and real path come from the server.
import { useRef, useState } from "react";
import { usePanelContext } from "@/components/panel-context";
import { toast } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { post } from "@/lib/api";
import { t } from "@/lib/i18n";
import { href, navigate } from "@/lib/route";

interface Found {
  id: string;
  name: string;
  root: string;
  exists: boolean;
}

/** The control that takes the focus back (A151-05): the one that opened the Dialog, else the selector, else the phone menu. */
function opener(from: HTMLElement | null): HTMLElement | null {
  const shown = (el: Element | null): el is HTMLElement => el instanceof HTMLElement && el.isConnected && el.offsetParent !== null;
  for (const el of [from, document.querySelector("[data-project-selector]"), document.querySelector('[data-sidebar="trigger"]')]) if (shown(el)) return el;
  return null;
}

/** A151-06: the title of the view opened after the addition takes the focus, also from Operations to another project's. */
function focusViewTitle(): void {
  const focus = () => document.getElementById("view-title")?.focus();
  // ponytail: the new view renders after the hashchange, sometimes inside a view transition; a frame later it is there.
  window.addEventListener("hashchange", () => requestAnimationFrame(() => requestAnimationFrame(focus)), { once: true });
}

export function AddProjectDialog() {
  const { addingProject, addFrom, closeAddProject, refresh, offline, project } = usePanelContext();
  const [path, setPath] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "checking" | "adding">("");
  const input = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  // An answer that arrives after «Cancel» or a newer request is not shown.
  const attempt = useRef(0);
  const leaving = useRef<"back" | "view">("back");

  // Every opening starts from an empty field (state adjusted during render, as in panel-context).
  const [wasOpen, setWasOpen] = useState(addingProject);
  if (wasOpen !== addingProject) {
    setWasOpen(addingProject);
    if (addingProject) {
      setPath("");
      setFound(null);
      setError("");
      setBusy("");
    }
  }

  const close = () => {
    attempt.current++;
    leaving.current = "back";
    closeAddProject();
  };
  const backToPath = (text: string) => {
    setFound(null);
    setError(text);
    // A151-02, A151-11: the error under the field, the text written still there, the focus on the field.
    requestAnimationFrame(() => input.current?.focus());
  };

  const check = async () => {
    if (!path.trim()) return backToPath(t.addProject.empty);
    const n = ++attempt.current;
    setBusy("checking");
    setError("");
    const reply = await post("/api/projects/check", { path });
    if (n !== attempt.current) return;
    setBusy("");
    const result = reply.status === 200 ? (reply.json as Found | null) : null;
    if (!result) return backToPath(reply.status === 0 ? t.addProject.noAnswer : reply.text || t.addProject.noAnswer);
    // A151-03: the focus on the title before «Check» goes, so a second Enter registers nothing.
    title.current?.focus();
    setFound(result);
  };

  const finish = (id: string, name: string | null) => {
    leaving.current = "view";
    closeAddProject();
    if (name) toast(t.ws.added(name));
    void refresh();
    if (id === project) document.getElementById("view-title")?.focus();
    else {
      focusViewTitle();
      navigate(href("overview", "", { project: id }));
    }
  };

  const add = async (folder: Found) => {
    title.current?.focus();
    const n = ++attempt.current;
    setBusy("adding");
    setError("");
    const reply = await post("/api/projects/register", { root: folder.root });
    if (n !== attempt.current) return;
    setBusy("");
    const id = reply.status === 200 ? (reply.json as { id?: string } | null)?.id : undefined;
    // Changed, refused or not written: back to the path with the reason (F151-01 §1, step 6).
    if (!id) return backToPath(reply.status === 0 ? t.addProject.noAnswer : reply.text || t.addProject.noAnswer);
    finish(id, folder.name);
  };

  const errorId = "add-project-error";
  return (
    <Dialog open={addingProject} onOpenChange={(open) => !open && close()}>
      <DialogContent
        className="sm:max-w-lg"
        initialFocus={input}
        finalFocus={() => (leaving.current === "view" ? false : opener(addFrom))}
      >
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1} className="outline-none">
            {!found ? t.addProject.title : found.exists ? t.addProject.existsTitle : t.addProject.confirmTitle}
          </DialogTitle>
          <DialogDescription>{!found ? t.addProject.text : found.exists ? t.addProject.existsText(found.name) : t.addProject.confirmText}</DialogDescription>
        </DialogHeader>

        {!found ? (
          <form
            id="add-project"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) void check();
            }}
          >
            <Field>
              <FieldLabel htmlFor="add-project-path">{t.addProject.label}</FieldLabel>
              <Input
                ref={input}
                id="add-project-path"
                value={path}
                onChange={(e) => setPath(e.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${errorId} add-project-hint` : "add-project-hint"}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className="font-mono"
              />
              {/* A151-02: the error as text under the field, read through aria-describedby, without role="alert". */}
              {error && (
                <p id={errorId} className="text-body-sm text-destructive">
                  {error}
                </p>
              )}
              <FieldDescription id="add-project-hint">{t.addProject.hint}</FieldDescription>
            </Field>
          </form>
        ) : (
          // A151-08: paths wrap, never cut, without horizontal scrolling.
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-body-sm">
            <dt className="eyebrow">{t.addProject.project}</dt>
            <dd className="break-words">{found.name}</dd>
            <dt className="eyebrow">{t.addProject.folder}</dt>
            <dd className="font-mono break-all">{found.root}</dd>
          </dl>
        )}

        {/* A151-04: the wait announced without moving the focus. */}
        <p role="status" className="sr-only">
          {busy === "checking" ? t.addProject.checking : busy === "adding" ? t.addProject.adding : ""}
        </p>

        <DialogFooter>
          {!found ? (
            <>
              <Button variant="outline" onClick={close}>
                {t.addProject.cancel}
              </Button>
              <Button type="submit" form="add-project" disabled={busy !== "" || offline}>
                {busy === "checking" && <Spinner aria-hidden />}
                {busy === "checking" ? t.addProject.checking : t.addProject.check}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" disabled={busy !== ""} onClick={() => backToPath("")}>
                {t.addProject.change}
              </Button>
              {found.exists ? (
                <Button onClick={() => finish(found.id, null)}>{t.addProject.open}</Button>
              ) : (
                <Button disabled={busy !== "" || offline} onClick={() => void add(found)}>
                  {busy === "adding" && <Spinner aria-hidden />}
                  {busy === "adding" ? t.addProject.adding : t.addProject.add}
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The button that opens «Add project», where the registry can be read (F151-01 §1: without it the notice says what to do). */
export function AddProjectButton({ variant = "outline", onOpen }: { variant?: "default" | "outline" | "ghost"; onOpen?: () => void }) {
  const { panel, offline, openAddProject } = usePanelContext();
  if (panel?.registry !== "ok") return null;
  return (
    <Button
      variant={variant}
      size="sm"
      disabled={offline}
      onClick={(e) => {
        onOpen?.();
        openAddProject(e.currentTarget);
      }}
    >
      {t.addProject.button}
    </Button>
  );
}
