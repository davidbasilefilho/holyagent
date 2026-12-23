/** @jsxImportSource react */
import { createFileRoute } from "@tanstack/react-router"

import { RoundChooser } from "../components/evaluate/chooser.tsx"
import { HideInvalid } from "../components/hide-invalid.tsx"
import { Page, PageHead } from "../components/page.tsx"
import { Block } from "../components/skeleton.tsx"
import { useBenchmark } from "../db/hooks.ts"
import { useHideInvalid } from "../lib/preferences.ts"
import { visibleRounds } from "../lib/rounds.ts"

/** Where evaluating starts: the rounds, each with how far its evaluation is, to choose one. */
export const Route = createFileRoute("/evaluate/")({ component: ChooseRoundPage })

function ChooseRoundPage() {
  const { rounds, ready } = useBenchmark()
  const hideInvalid = useHideInvalid()
  return (
    <Page className="flex flex-col gap-10">
      <PageHead title="Evaluate" lead="Choose a round to score." actions={<HideInvalid />} />
      {ready ? (
        <RoundChooser rounds={visibleRounds(rounds, hideInvalid)} />
      ) : (
        <Block className="h-72" />
      )}
    </Page>
  )
}
