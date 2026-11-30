// Chains of calls to AIgentrica's tools in Claude Code sessions (F45-01): how many calls in a row the model makes and
// how many result bytes are intermediate, that is followed by another call. It is the measure to decide on Code Mode.
// Usage: npm run -s tool-chains -- [<project folder> ...] [--all] [--server <name>] [--date YYYY-MM-DD]
// Without folders it reads the current project; --all reads all Claude Code projects. Without --server it counts the
// servers with «aigentrica» in the name; with --server only the one with that name. It prints Markdown on stdout,
// only counts and bytes.
import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { today } from "../packages/mcp/src/prompt.ts";
import { claudeProjectDir, MAIN, readable, sessionFiles } from "../packages/mcp/src/usage.ts";
import { chainsReport, chainStats, fileChains, type SessionChains } from "./tool-chains-lib.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { all: { type: "boolean" }, server: { type: "string" }, date: { type: "string" } } });

const projectsDir = dirname(claudeProjectDir(process.cwd()));
const dirs = values.all
  ? (await readdir(projectsDir, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory()).map((e) => join(projectsDir, e.name))
  : (positionals.length > 0 ? positionals : [process.cwd()]).map((root) => claudeProjectDir(root));

const sessions: SessionChains[] = [];
let skipped = 0;
for (const dir of dirs) {
  const byId = new Map<string, SessionChains>();
  for (const file of await sessionFiles(dir)) {
    if (!(await readable(file.path))) {
      skipped++;
      continue;
    }
    const lines: string[] = [];
    for await (const line of createInterface({ input: createReadStream(file.path, { encoding: "utf8" }), crlfDelay: Infinity })) lines.push(line);
    const chains = fileChains(lines, values.server);
    const s = byId.get(file.session) ?? { chains: [], subagentChains: 0 };
    s.chains.push(...chains);
    if (file.agent !== MAIN) s.subagentChains += chains.length;
    byId.set(file.session, s);
  }
  sessions.push(...byId.values());
}

console.log(chainsReport(chainStats(sessions, dirs.length, skipped), values.date ?? today()));
