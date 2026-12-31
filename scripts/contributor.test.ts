// F179-03: whoever clones only this repository is guided with what the clone holds. The rules for contributors come
// first and do not send anyone to the private repositories; the plan CONTRIBUTING.md shows passes `check`; the two
// proposal forms stay twins, because the check on pull requests and the import read their headings.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkProject, hasProblems } from "../packages/mcp/src/check.ts";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8").replaceAll("\r\n", "\n");
const PRIVATE = /aigentrica-(?:state|site)/;

test("AGENTS.md: the contributor's rules come before the maintainer's and need nothing private", () => {
  const text = read("AGENTS.md");
  const first = text.indexOf("## First: contributor or maintainer?");
  const contributor = text.indexOf("## Working as a contributor");
  const maintainer = text.indexOf("# Rules for the maintainer");
  assert.ok(first > 0 && first < contributor && contributor < maintainer);
  assert.doesNotMatch(text.slice(contributor, maintainer), PRIVATE);
  // The files and commands it names are in the clone.
  for (const path of ["CONTRIBUTING.md", "DECISIONS.md", "packages/mcp/CHANGELOG.md", "packages/mcp/src/server.ts", ".github/ISSUE_TEMPLATE/proposal.yml"]) {
    assert.ok(text.slice(contributor, maintainer).includes(path), path);
    assert.doesNotThrow(() => read(path), path);
  }
});

test("CONTRIBUTING.md, the forms and the pull request template never point to the private repositories", () => {
  for (const path of ["CONTRIBUTING.md", "DECISIONS.md", ".github/pull_request_template.md", ".github/ISSUE_TEMPLATE/proposal.yml", ".github/ISSUE_TEMPLATE/proposta.yml"]) {
    assert.doesNotMatch(read(path), PRIVATE, path);
  }
});

test("the rules hold no path of a personal computer", () => {
  for (const path of ["AGENTS.md", "CLAUDE.md", "CONVENTIONS.md", "CONTRIBUTING.md", "DECISIONS.md", "LIBRARY.md", "SECURITY.md"]) {
    assert.doesNotMatch(read(path), /\/(?:Users|home)\/[\w.-]+\/|[A-Z]:\\Users\\/, path);
  }
});

test("the plan shown in CONTRIBUTING.md passes check, to do and done", () => {
  const text = read("CONTRIBUTING.md");
  const block = (from: string) => {
    const found = /^```md\n([\s\S]*?)^```$/m.exec(text.slice(text.indexOf(from)))?.[1];
    assert.ok(text.includes(from) && found, from);
    return found;
  };
  const evidence = /``\s*(- \*\*F1-01\*\*.*?)\s*``/.exec(text)?.[1];
  assert.ok(evidence);
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "contributor-plan-")));
  try {
    mkdirSync(join(dir, "plan"));
    writeFileSync(join(dir, "plan/README.md"), block("Create `plan/README.md`:"));
    const phase = block("and `plan/01-contribution.md`:");
    for (const content of [phase, `${phase.replace("| to do |", "| done |")}\n${evidence}\n`]) {
      writeFileSync(join(dir, "plan/01-contribution.md"), content);
      const issues = checkProject(dir);
      assert.equal(hasProblems(issues), false, JSON.stringify(issues));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("git ignores the contributor's plan, not the starter's", () => {
  const ignored = (path: string) => spawnSync("git", ["check-ignore", "-q", path], { cwd: root }).status === 0;
  assert.equal(ignored("plan/README.md"), true);
  assert.equal(ignored("audit/x/finding.json"), true);
  assert.equal(ignored("starter/en/plan/README.md"), false);
  assert.equal(execFileSync("git", ["ls-files", "plan", "audit"], { cwd: root, encoding: "utf8" }), "");
});

test("the two proposal forms have the same fields, in the same order", () => {
  const shape = (path: string) => {
    const text = read(path);
    return {
      ids: [...text.matchAll(/^ {4}id: (\w+)$/gm)].map((m) => m[1]),
      types: [...text.matchAll(/^ {2}- type: (\w+)$/gm)].map((m) => m[1]),
      required: [...text.matchAll(/^ {6}required: true$/gm)].length,
      label: /^labels: (.*)$/m.exec(text)?.[1],
    };
  };
  const english = shape(".github/ISSUE_TEMPLATE/proposal.yml");
  assert.deepEqual(english.ids, ["problem", "goal", "existing", "requirements", "tasks", "criteria", "out", "who"]);
  assert.equal(english.label, "[proposal]");
  assert.deepEqual(shape(".github/ISSUE_TEMPLATE/proposta.yml"), english);
});
