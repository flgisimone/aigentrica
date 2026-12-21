import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

// Only TypeScript for Node: the site, with the Next rules, is in the private aigentrica-site repository (F17).
export default defineConfig([
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { varsIgnorePattern: "^_", argsIgnorePattern: "^_" }],
      // F145-14: the highest value left after splitting the large functions. It only goes down; a function above it is
      // split, or says next to it why it stays whole.
      complexity: ["error", 28],
    },
  },
  {
    // The catalogue is the common source of site and MCP server: it does not depend on Next, React or the browser.
    files: ["packages/catalog/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: ["next", "next/*", "react", "react/*", "react-dom", "react-dom/*"] }],
    },
  },
  // The panel page (F66) is React: the rules of hooks catch effects with missing dependencies and hooks out of order.
  { files: ["packages/panel/**/*.{ts,tsx}"], ...reactHooks.configs.flat.recommended },
  // The examples/ projects are faulty on purpose (agent test cases): they are not checked.
  globalIgnores(["**/dist/**", "packages/mcp/src/page/**", "**/node_modules/**", "packages/mcp/agents/**", "examples/projects/**", "packages/mcp/examples/**"]),
]);
