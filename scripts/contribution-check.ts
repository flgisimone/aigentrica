// The check on pull requests from outside (F179-04), run by .github/workflows/contribution.yml: red when a pull request
// over the limits of a small fix has no issue or no evidence, with what to add. The rules are in contribution-lib.ts.
// It reads the pull request from the event file, never from the command line, and the changed files from GitHub's API.
import { appendFileSync, readFileSync } from "node:fs";
import { checkContribution, isExempt, REPO, type ChangedFile, type PullRequest } from "./contribution-lib.ts";

const PER_PAGE = 100;

async function changedFiles(number: number): Promise<ChangedFile[]> {
  const files: ChangedFile[] = [];
  // GitHub lists at most 3000 files: 30 pages.
  for (let page = 1; page <= 30; page++) {
    const response = await fetch(`https://api.github.com/repos/${REPO}/pulls/${number}/files?per_page=${PER_PAGE}&page=${page}`, {
      headers: { accept: "application/vnd.github+json", authorization: `Bearer ${process.env.GITHUB_TOKEN}` },
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} to the list of changed files: run the check again`);
    const rows = (await response.json()) as ChangedFile[];
    files.push(...rows);
    if (rows.length < PER_PAGE) break;
  }
  return files;
}

const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8")) as { pull_request: PullRequest };
const pr = event.pull_request;
const { ok, message } = checkContribution(pr, isExempt(pr) ? [] : await changedFiles(pr.number));
console.log(message);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${message}\n`);
if (!ok) {
  console.log("::error title=Issue or evidence missing::The summary of this check says what to add to the description.");
  process.exitCode = 1;
}
