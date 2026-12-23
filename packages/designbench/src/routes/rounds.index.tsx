/** @jsxImportSource react */
import { IconArrowsLeftRight } from "@tabler/icons-react"
import { createFileRoute } from "@tanstack/react-router"

import { HideInvalid } from "../components/hide-invalid.tsx"
import { OriginLink } from "../components/origin-link.tsx"
import { Page, PageHead } from "../components/page.tsx"
import { RoundsTable } from "../components/rounds-table.tsx"
import { Block } from "../components/skeleton.tsx"
import { buttonClass } from "../components/ui/button.tsx"
import { useBenchmark } from "../db/hooks.ts"
import { useHideInvalid } from "../lib/preferences.ts"
import { visibleRounds } from "../lib/rounds.ts"

/** The rounds list: every round with both conditions side by side. */
export const Route = createFileRoute("/rounds/")({ component: RoundsPage })

function RoundsPage() {
  const { rounds, ready } = useBenchmark()
  const hideInvalid = useHideInvalid()
  return (
    <Page className="flex flex-col gap-10">
      <PageHead
        title="Rounds"
        lead="Each round holds both builds of the same brief."
        actions={
          <>
            <HideInvalid />
            <OriginLink to="/compare" className={buttonClass("quiet", "md")}>
              <IconArrowsLeftRight aria-hidden size={18} />
              Compare rounds
            </OriginLink>
          </>
        }
      />
      {ready ? (
        <RoundsTable rounds={visibleRounds(rounds, hideInvalid)} />
      ) : (
        <Block className="h-72" />
      )}
    </Page>
  )
}
