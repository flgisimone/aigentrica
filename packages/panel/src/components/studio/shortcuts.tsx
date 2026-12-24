// The keys of the Prototypes studio, in a Dialog.
import { MousePointer2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { S } from "@/components/studio/common";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";

export function Shortcuts({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  const rows: [ReactNode, string][] = [
    [<Kbd key="0">0</Kbd>, S.keys.fit],
    [<Kbd key="1">1</Kbd>, S.keys.actual],
    [
      <span key="pm" className="flex gap-1">
        <Kbd>+</Kbd>
        <Kbd>−</Kbd>
      </span>,
      S.keys.zoomStep,
    ],
    [
      <span key="w" className="flex gap-1">
        <Kbd>Ctrl</Kbd>
        <Kbd>⌘</Kbd>
      </span>,
      S.keys.zoom,
    ],
    [
      <span key="a" className="flex gap-1">
        <Kbd>←</Kbd>
        <Kbd>↑</Kbd>
        <Kbd>→</Kbd>
        <Kbd>↓</Kbd>
      </span>,
      S.keys.pan,
    ],
    [<MousePointer2Icon key="d" aria-hidden className="size-4" />, S.keys.drag],
    [<Kbd key="s">Space</Kbd>, S.keys.panDrag],
    [<Kbd key="i">I</Kbd>, S.keys.interact],
    [<Kbd key="q">?</Kbd>, S.keys.help],
  ];
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{S.shortcuts}</DialogTitle>
          <DialogDescription>
            {S.shortcutsOff} {S.keys.browserZoom}
          </DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2">
          {rows.map(([keys, text]) => (
            <div key={text} className="contents">
              <dt>{keys}</dt>
              <dd className="text-body-sm">{text}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
