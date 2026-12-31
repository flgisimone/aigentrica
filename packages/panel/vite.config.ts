// The panel page (F66): Vite builds it into packages/mcp/src/page, where panel.ts serves it from (also from the source
// server) and prepack copies it into the package. The panel's CSP is `default-src 'self'`: no inline assets (data: URIs),
// no inline scripts or styles in the HTML.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// `PANEL_URL=<url> npm run dev`: the URL of a panel already running; the proxy adds the cookie and the Origin that the
// panel server requires, so the page in Vite talks to a real server.
// The SIL Open Font License asks that the licence travel with the fonts: one text file per font next to the bundle (the
// server does not serve .txt files).
const require = createRequire(import.meta.url);
const fontLicenses: Plugin = {
  name: "font-licenses",
  generateBundle() {
    for (const font of ["inter", "jetbrains-mono"]) {
      const source = readFileSync(require.resolve(`@fontsource-variable/${font}/LICENSE`), "utf8");
      this.emitFile({ type: "asset", fileName: `fonts/${font}-LICENSE.txt`, source });
    }
    // F177-13: highlight.js (BSD-3-Clause, which asks for it) and what carries it. Read by path: «exports» hides the files.
    for (const [name, file] of [["highlight.js", "LICENSE"], ["lowlight", "license"], ["devlop", "license"]] as const) {
      const source = readFileSync(new URL(`../../node_modules/${name}/${file}`, import.meta.url), "utf8");
      this.emitFile({ type: "asset", fileName: `licenses/${name}-LICENSE.txt`, source });
    }
  },
};

const panel = process.env.PANEL_URL ? new URL(process.env.PANEL_URL) : null;

export default defineConfig({
  plugins: [react(), tailwindcss(), fontLicenses],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: {
    outDir: fileURLToPath(new URL("../mcp/src/page", import.meta.url)),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    // F161-15: the installer's page is a second entry with the same components; its own server serves it.
    rolldownOptions: { input: ["index.html", "installer.html"].map((name) => fileURLToPath(new URL(name, import.meta.url))) },
    // ponytail: the panel's code all at the first load, about 1 MB (320 kB gzip; the shared part is split since F161-15), read from 127.0.0.1 once per opening: without cache the title of
    // Operations shows in 76 ms, 257 ms with a CPU four times slower (F154-06). Loading the studio (34 kB) on demand saved
    // 5 ms (F145-12); split only if the first load of the panel shows a visible wait beyond the loading states.
    chunkSizeWarningLimit: 1000,
  },
  server: panel
    ? {
        proxy: {
          "/api": {
            target: panel.origin,
            changeOrigin: true,
            headers: { cookie: `aigentrica_panel_${panel.port}=${panel.searchParams.get("t")}`, origin: panel.origin },
          },
        },
      }
    : {},
});
