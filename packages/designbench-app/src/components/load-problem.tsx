/** @jsxImportSource react */
import { useBenchmark } from "../db/hooks.ts"
import { cn } from "../lib/cn.ts"
import { Button } from "./ui/button.tsx"
import { Callout } from "./ui/card.tsx"

/** Says that the rounds could not be loaded, with a way to try again; nothing while they can. */
export function LoadProblem() {
  const { failed } = useBenchmark()
  return (
    <div className={cn("mx-auto w-full max-w-[76rem] px-4 pt-8 sm:px-8", !failed && "hidden")}>
      <Callout tone="error" title="The rounds could not be loaded">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>Check your connection, then try again.</p>
          <Button size="sm" onClick={() => location.reload()}>
            Try again
          </Button>
        </div>
      </Callout>
    </div>
  )
}
