// Checks the orchestration of a Claude Code session (F34-01; since F62 also `aigentrica-mcp eval`): npm run -s orchestration -- <session.jsonl> [--subagents-asked]
// The file is in ~/.claude/projects/<project>/; only the main file is read, not the subagents' ones.
import { readFileSync } from "node:fs";
import { checkOrchestration, toolCalls } from "../packages/mcp/src/orchestration.ts";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
if (!file) {
  console.error("Usage: npm run -s orchestration -- <session.jsonl> [--subagents-asked]");
  process.exit(1);
}
const calls = toolCalls(readFileSync(file, "utf8").split("\n"));
console.log(`Chiamate ai tool: ${calls.length}`);
console.log(calls.map((c, i) => `${i + 1}. ${c.name}${c.target ? ` ${c.target}` : ""}`).join("\n"));
console.log("");
const checks = checkOrchestration(calls, args.includes("--subagents-asked"));
for (const c of checks) console.log(`${c.ok ? "OK " : "NO "} ${c.criterion}: ${c.detail}`);
process.exit(checks.every((c) => c.ok) ? 0 : 2);
