import type { ReactNode } from "react";

/** A text that appears under an entry opens in height (F85); it is there from the start for who reads it. */
export function Reveal({ children }: { children: ReactNode }) {
  return (
    <div className="col-span-full grid grid-rows-[1fr] transition-[grid-template-rows] duration-(--duration-enter) ease-(--ease-enter) starting:grid-rows-[0fr]">
      {/* The padding leaves room for the focus ring, which overflow-hidden would cut. */}
      <div className="-mx-1 min-w-0 overflow-hidden px-1 pb-1">{children}</div>
    </div>
  );
}
