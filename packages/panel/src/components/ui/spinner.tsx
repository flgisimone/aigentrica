import { Loader2Icon } from "lucide-react"

import { t } from "@/lib/i18n"
import { cn } from "@/lib/utils"

// From the shadcn registry (base-nova), changed in F66: the lucide icon and the label in the panel's language.
function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <Loader2Icon
      data-slot="spinner"
      role="status"
      aria-label={t.loading}
      className={cn("size-4 animate-spin", className)}
      {...props}
    />
  )
}

export { Spinner }
