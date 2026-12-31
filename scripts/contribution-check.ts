// The check on pull requests from outside (F179-04), run by .github/workflows/contribution.yml: red when a pull request
// over the limits of a small fix has no issue or no evidence, with what to add. The rules are in contribution-lib.ts.
// It reads the pull request from the event file, never from the command line, and the changed files from GitHub's API.
import { appendFileSync, readFileSync } from "node:fs";
import { checkContribution, isExempt, type ChangedFile, type PullRequest } from "./contribution-lib.ts";
import { pages } from "./github-api.ts";

const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8")) as { pull_request: PullRequest };
const pr = event.pull_request;
// GitHub lists at most 3000 files: 30 pages.
const { ok, message } = checkContribution(pr, isExempt(pr) ? [] : await pages<ChangedFile>(`pulls/${pr.number}/files`, 30));
console.log(message);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${message}\n`);
if (!ok) {
  console.log("::error title=Issue or evidence missing::The summary of this check says what to add to the description.");
  process.exitCode = 1;
}
