// The page of the installer (F161-15), served by packages/mcp/src/installer.ts: a second entry of this build, with the
// panel's components, styles and theme, and nothing of the panel's data.
import { CSPProvider } from "@base-ui/react/csp-provider";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { InstallerPage } from "@/installer/page";
import "@/lib/prefs";
import "../index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CSPProvider disableStyleElements>
      <InstallerPage />
    </CSPProvider>
  </StrictMode>,
);
