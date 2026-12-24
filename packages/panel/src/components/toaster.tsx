// Short notices (F66-UX-08): our own instead of Sonner, which injects an inline <style> that the CSP 'self' blocks. One
// live region, read by screen readers; each notice stays 6 s or until closed. With the page in the background and the
// browser's permission, also a system notification.
import { XIcon } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";

interface Toast {
  id: number;
  text: string;
}

let toasts: Toast[] = [];
let next = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function dismiss(id: number) {
  toasts = toasts.filter((x) => x.id !== id);
  emit();
}

export function toast(text: string, notifyInBackground = false) {
  const id = next++;
  toasts = [...toasts.slice(-2), { id, text }];
  emit();
  setTimeout(() => dismiss(id), 6000);
  if (notifyInBackground && document.visibilityState !== "visible" && "Notification" in window && Notification.permission === "granted") {
    const notification = new Notification(t.title, { body: text });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function Toaster() {
  const list = useSyncExternalStore(subscribe, () => toasts);
  return (
    <div role="status" aria-live="polite" className="fixed right-4 bottom-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
      {list.map((x) => (
        <div key={x.id} className="flex items-start gap-3 rounded-lg border bg-popover p-3 text-sm shadow-lg">
          <p className="flex-1">{x.text}</p>
          <Button variant="ghost" size="icon-sm" onClick={() => dismiss(x.id)} aria-label={t.close}>
            <XIcon />
          </Button>
        </div>
      ))}
    </div>
  );
}
