// F128-02: the resume message and the links that open it in Claude Code, composed from the plan and the served root.
// Pure, as model.ts: the texts come from the caller, in the panel's language. The folder is the root the server sends
// (SEC-127-05), never typed in the page; Claude Code asks to confirm it and sends nothing without Enter (F127-03).
import type { Project } from "../../../mcp/src/project.ts";

export interface ResumeTexts {
  next: (phase: string, title: string, file: string | null, taskId: string, task: string) => string;
  done: (phase: string, title: string, file: string | null) => string;
}

export interface Resume {
  message: string;
  folder: string;
  /** claude-cli://open, null when the message is longer than the link allows. */
  terminal: string | null;
  /** claude://code/new (Claude's desktop app), null when the message is longer than the link allows. */
  desktop: string | null;
}

/** The longest `q` each link takes, in characters (F127-01, «Alternative esistenti»). */
export const TERMINAL_MAX = 5000;
export const DESKTOP_MAX = 14000;

/** The task text without a final full stop, since the message adds its own. */
const sentence = (text: string) => text.trim().replace(/\.$/, "");

/** null with no phase in progress: there is nothing to resume. */
export function composeResume(project: Pick<Project, "openPhase" | "phases">, root: string, texts: ResumeTexts): Resume | null {
  const open = project.openPhase;
  if (!open) return null;
  const file = project.phases.find((p) => p.id === open.id)?.file ?? null;
  // «F128 — Link di ripresa» is written «F128 «Link di ripresa»»: the id stays outside the quotes.
  const rest = open.title.startsWith(open.id) ? /^\s*[—–:-]\s*(.+)$/.exec(open.title.slice(open.id.length))?.[1] : undefined;
  const title = rest ?? open.title;
  const task = open.tasks.find((t) => !t.done && t.state !== "cancelled");
  const message = task ? texts.next(open.id, title, file, task.id, sentence(task.task)) : texts.done(open.id, title, file);
  const q = encodeURIComponent(message);
  const folder = encodeURIComponent(root);
  return {
    message,
    folder: root,
    terminal: message.length <= TERMINAL_MAX ? `claude-cli://open?cwd=${folder}&q=${q}` : null,
    desktop: message.length <= DESKTOP_MAX ? `claude://code/new?folder=${folder}&q=${q}` : null,
  };
}

/**
 * F151-07: a new Claude Code session in the project's folder, with no message: the user writes the first one. The folder
 * is the served root, never typed in the page (SEC-127-05). ponytail: claude://code/new stays out until it is tried in
 * Claude's desktop app (F151-04).
 */
export const newSessionLink = (root: string): string => `claude-cli://open?cwd=${encodeURIComponent(root)}`;
