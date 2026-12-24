# TypeScript 7.1

Source: typescript · Version: 7.1 · Verified on: 2026-12-24 · Recheck by: 2027-03-24 · Roles: AISA-02, AISA-04, AISA-05, AISA-06, AISA-08, AISA-10, AISA-12

## Notion
TypeScript 7.1 has been stable since 17 December 2026 (npm version 7.1.2). TypeScript 7 is the compiler rewritten in Go, about ten times faster than 6.0; it is still installed as the typescript package and the command is still tsc. 6.0 was the last version built on the JavaScript code; to keep it next to 7 there is the @typescript/typescript6 package, with the tsc6 command.

Since 7.0 some defaults are different: strict is on, module is esnext, types is an empty list (restored with the value «*»), rootDir is the project folder. Options that were already deprecated are errors, among them target es5, downlevelIteration, moduleResolution node or node10 and classic, baseUrl, esModuleInterop set to false.

7.0 had no programmatic API; 7.1 brings a new one, split into entry points (typescript/sync, typescript/async, typescript/fs, typescript/ast and others). It also brings content mappers, the plugin point that lets tsc check formats such as Vue, Astro and Svelte: they are registered in tsconfig and some are still pre-releases. es2026 becomes a stable value of target and lib. Two changes can bring new errors in a build: the updated DOM types and stricter checks on distributive type parameters.

## How it applies
- The 7.1 API is not the 6.0 one: do not assume that a tool written for the old API works on 7.1 because an API exists again. The announcement does not mention typescript-eslint or Angular: check on each tool (lint, editor, framework) which TypeScript versions it declares, and until it supports 7.1 keep 6.0 or the typescript6 package for that tool.
- The recommended path goes through 6.0: a project that compiles cleanly on 6.0, without ignoreDeprecations, should compile the same way on 7.0. From 7.0 to 7.1 run a full type check and read the new errors.
- In an upgrade from 6.0 or earlier, list the tsconfig options that become errors and the defaults that change (types, rootDir, strict), with the proposed change.
- A content mapper is third-party code run during the build: assess it like any other dependency.
