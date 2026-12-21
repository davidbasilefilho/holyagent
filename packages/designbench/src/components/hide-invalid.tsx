/** @jsxImportSource react */
import { useBenchmark } from "../db/hooks.ts"
import { cn } from "../lib/cn.ts"
import { setHideInvalid, useHideInvalid } from "../lib/preferences.ts"
import { Switch } from "./ui/switch.tsx"

/**
 * The switch that leaves invalid rounds out of a list of rounds, put beside the list it filters. It
 * is there only while some round is invalid, since with none it would change nothing.
 */
export function HideInvalid({ className }: { readonly className?: string }) {
  const { rounds } = useBenchmark()
  const hideInvalid = useHideInvalid()
  return (
    <Switch
      checked={hideInvalid}
      onCheckedChange={setHideInvalid}
      className={cn(
        "-mx-2.5 sm:mx-0 sm:-mr-2.5",
        rounds.every((round) => round.invalid === null) && "hidden",
        className,
      )}>
      Hide invalid rounds
    </Switch>
  )
}
