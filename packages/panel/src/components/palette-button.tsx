// The palette's button and keys (F76-04): always in the page, while the palette itself (Base UI Autocomplete, about 70 KB)
// is a separate chunk loaded the first time it opens (AISA-11, F76), and then stays mounted so the Dialog gives the focus
// back on closing.
import { SearchIcon } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { usePanelContext } from "@/components/panel-context";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { t } from "@/lib/i18n";

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const Palette = lazy(() => import("@/components/palette"));

/** The «Search ⌘K» button of the top bar: the palette is also reachable without the keyboard. */
export function PaletteButton() {
  const { setPaletteOpen } = usePanelContext();
  return (
    <Button variant="outline" size="sm" onClick={() => setPaletteOpen(true)} className="gap-2 text-muted-foreground">
      <SearchIcon aria-hidden />
      {/* F118-05: with System in the top bar, below 400 px only the icon; the word stays the button's name. */}
      <span className="max-[399px]:sr-only">{t.search}</span>
      <Kbd aria-hidden className="hidden sm:inline-flex md:hidden lg:inline-flex">
        {isMac ? "⌘K" : "Ctrl K"}
      </Kbd>
    </Button>
  );
}

export function PaletteHost() {
  const { paletteOpen, setPaletteOpen } = usePanelContext();
  const [loaded, setLoaded] = useState(false);
  if (paletteOpen && !loaded) setLoaded(true);

  // Cmd+K on macOS, Ctrl+K elsewhere, from every view; the same keys close it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (isMac ? e.metaKey : e.ctrlKey) && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        setPaletteOpen(!paletteOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paletteOpen, setPaletteOpen]);

  return loaded ? (
    <Suspense fallback={null}>
      <Palette />
    </Suspense>
  ) : null;
}
