import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

// Only TypeScript for Node: the site, with the Next rules, is in the private aigentrica-site repository (F17).
export default defineConfig([
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { varsIgnorePattern: "^_", argsIgnorePattern: "^_" }],
    },
  },
  {
    // The catalogue is the common source of site and MCP server: it does not depend on Next, React or the browser.
    files: ["packages/catalog/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: ["next", "next/*", "react", "react/*", "react-dom", "react-dom/*"] }],
    },
  },
  // The examples/ projects are faulty on purpose (agent test cases): they are not checked.
  globalIgnores(["**/dist/**", "**/node_modules/**", "packages/mcp/agents/**", "examples/projects/**", "packages/mcp/examples/**"]),
]);
