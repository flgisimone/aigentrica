// The fixed messages of the bot (F179-15), run by .github/workflows/bot.yml: a proposal received, a proposal accepted, a
// pull request received with what it is missing, the version in which a merged pull request came out. No model. One
// message for each event, on a hidden mark that counts only when github-actions[bot] wrote it.
// What people write is data: it is read to choose the message and never enters a message, a command or the log.
// Pull requests from forks give their workflow a token that only reads, so theirs go out in a scheduled run from the
// default branch, which never downloads the pull request; so do the releases, because an event caused by a workflow's
// token starts no other workflow.
import { readFileSync } from "node:fs";
import { checkContribution, isExempt, REPO, type ChangedFile, type PullRequest } from "./contribution-lib.ts";
import { github, pages } from "./github-api.ts";

/** Reads a path of the repository, or posts `body` to it. */
export type Api = (path: string, body?: object) => Promise<unknown>;

/** Older pull requests were answered by hand (#142–#145): the bot says nothing about their arrival. */
export const SINCE = "2026-12-31T00:00:00Z";
/** Messages in one run: a burst of pull requests does not become a burst of messages. */
export const MAX_MESSAGES = 20;
/** A release older than this is not announced: a run that starts again after a long stop does not write about the past. */
const FRESH_MS = 7 * 24 * 60 * 60_000;
const BOT = "github-actions[bot]";

type Event = "received" | "accepted" | "pull" | "released";
const mark = (event: Event) => `<!-- aigentrica-bot:${event} -->`;

const RULES = `https://github.com/${REPO}/blob/main/CONTRIBUTING.md#from-a-proposal-to-a-release`;
const AUTOMATIC = "*This message is automatic. A person reads what you write here and answers.*";

export const TEXTS = {
  received: `Thank you for this proposal. We have received it.

Please wait before you write code: a proposal is accepted when the maintainer adds the \`planned\` label. If you want to change the description, do it now, before the label.`,
  accepted: `This proposal is accepted: it has the \`planned\` label, and we follow the work here.

If you said you will do it, you can start. The steps, from your plan to the pull request, are in [CONTRIBUTING.md](${RULES}). Please do not change the title or the description from now on: write what changes in a comment.`,
  pull: (check: string) => `Thank you for this pull request. We have received it.

${check}

If this is your first pull request here, the checks start only after the maintainer approves them.`,
  released: (version: string) => `This work is out in version ${version}. Thank you!

What is new: [CHANGELOG](https://github.com/${REPO}/blob/v${version}/packages/mcp/CHANGELOG.md).`,
};

interface Comment {
  body: string | null;
  user: { login: string } | null;
}

const COMMENT_PAGES = 10;

/** Writes the message once; true if it wrote it. `text` is asked only when there is a message to write. */
async function say(api: Api, number: number, event: Event, text: () => string | Promise<string>): Promise<boolean> {
  const comments = await pages<Comment>(`issues/${number}/comments`, COMMENT_PAGES, api);
  // With more comments than it reads the bot cannot know: it stays silent.
  if (comments.length === COMMENT_PAGES * 100) return false;
  if (comments.some(({ body, user }) => user?.login === BOT && body?.includes(mark(event)))) return false;
  await api(`issues/${number}/comments`, { body: `${await text()}\n\n${AUTOMATIC}\n${mark(event)}` });
  return true;
}

export interface Issue extends Pick<PullRequest, "number" | "author_association" | "user"> {
  title: string;
  state: string;
  locked: boolean;
  labels: { name: string }[];
}

/** An issue opened or labelled: the message depends on its labels, not on the event, so two events do not write twice. */
// ponytail: no limit across runs for someone who opens many proposals; each gets one message. Count them per author if
// it ever happens.
export async function onIssue(issue: Issue, api: Api): Promise<number> {
  const labels = issue.labels.map(({ name }) => name);
  const proposal = labels.includes("proposal") || /^\s*(?:proposal|proposta):/i.test(issue.title);
  if (!proposal || issue.state !== "open" || issue.locked || isExempt(issue)) return 0;
  const event = labels.includes("planned") ? "accepted" : "received";
  return Number(await say(api, issue.number, event, () => TEXTS[event]));
}

interface Pull extends PullRequest {
  created_at: string;
  merged_at: string | null;
  merge_commit_sha: string | null;
  locked: boolean;
}

interface Release {
  tag_name: string;
  published_at: string;
  draft: boolean;
  prerelease: boolean;
}

/** The first release that contains the pull request, or null. */
async function releaseOf(pull: Pull, releases: readonly Release[], api: Api): Promise<Release | null> {
  for (const release of releases.filter(({ published_at }) => published_at > pull.merged_at!)) {
    const { status } = (await api(`compare/${release.tag_name}...${pull.merge_commit_sha}?per_page=1`)) as { status: string };
    if (status === "behind" || status === "identical") return release;
  }
  return null;
}

/** The scheduled run. A pull request that fails does not stop the others; `failed` holds their numbers. */
export async function onSchedule(api: Api, now: number): Promise<{ sent: number; failed: number[] }> {
  let sent = 0;
  const failed: number[] = [];
  const each = async (pulls: readonly Pull[], write: (pull: Pull) => Promise<boolean>) => {
    for (const pull of pulls) {
      if (sent === MAX_MESSAGES) return;
      if (pull.locked || isExempt(pull)) continue;
      try {
        if (await write(pull)) sent++;
      } catch {
        failed.push(pull.number);
      }
    }
  };

  const open = await pages<Pull>("pulls?state=open&sort=created&direction=asc", 5, api);
  await each(open.filter((pull) => pull.created_at >= SINCE), (pull) =>
    say(api, pull.number, "pull", async () => TEXTS.pull(checkContribution(pull, await pages<ChangedFile>(`pulls/${pull.number}/files`, 30, api)).message)),
  );

  const releases = ((await api("releases?per_page=30")) as Release[])
    .filter(({ tag_name, draft, prerelease }) => !draft && !prerelease && /^v\d+\.\d+\.\d+$/.test(tag_name))
    .sort((a, b) => a.published_at.localeCompare(b.published_at));
  const isFresh = ({ published_at }: Release) => now - Date.parse(published_at) < FRESH_MS;
  if (!releases.some(isFresh)) return { sent, failed };
  const closed = (await api("pulls?state=closed&sort=updated&direction=desc&per_page=100")) as Pull[];
  await each(closed.filter((pull) => pull.merged_at !== null && pull.merged_at >= SINCE), async (pull) => {
    const release = await releaseOf(pull, releases, api);
    return release !== null && isFresh(release) && say(api, pull.number, "released", () => TEXTS.released(release.tag_name.slice(1)));
  });
  return { sent, failed };
}

if (import.meta.main) {
  if (process.env.GITHUB_EVENT_NAME === "issues") {
    const { issue } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8")) as { issue: Issue };
    console.log(`Messages sent: ${await onIssue(issue, github)}.`);
  } else {
    const { sent, failed } = await onSchedule(github, Date.now());
    console.log(`Messages sent: ${sent}.`);
    if (failed.length > 0) {
      console.log(`::error title=Bot::No answer for ${failed.map((n) => `#${n}`).join(", ")}: the next run tries again.`);
      process.exitCode = 1;
    }
  }
}
