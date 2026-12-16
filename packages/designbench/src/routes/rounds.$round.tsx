/** @jsxImportSource react */
import {
  IconChecklist,
  IconGitCompare,
  IconListDetails,
  IconPhoto,
  IconShieldCheck,
} from "@tabler/icons-react"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { Activity } from "react"

import { OriginLink } from "../components/origin-link.tsx"
import { Captures } from "../components/round/captures.tsx"
import { Gates } from "../components/round/gates.tsx"
import { JudgeReport } from "../components/round/judge-report.tsx"
import type { ReportPick } from "../components/round/judge-report.tsx"
import { Overview } from "../components/round/overview.tsx"
import { Block } from "../components/skeleton.tsx"
import { VerdictBadge } from "../components/status.tsx"
import { Tabs } from "../components/ui/tabs.tsx"
import { useBenchmark } from "../db/hooks.ts"
import { formatWhen, shortCommit } from "../lib/format.ts"
import { oneOf, oneOfNumber } from "../lib/search.ts"
import { CONDITIONS, VISIONS } from "../shared/benchmark.ts"
import type { Condition } from "../shared/benchmark.ts"
import type { RunRow } from "../shared/data.ts"

const TABS = ["summary", "judge", "gates", "captures"] as const

/**
 * One round: its summary, the judge report, the gates and the captures; the search names the tab
 * and the vision in view.
 */
export const Route = createFileRoute("/rounds/$round")({
  validateSearch: (search: Record<string, unknown>) => ({
    tab: oneOf(search.tab, TABS, "summary"),
    condition: oneOf(search.condition, CONDITIONS, "holyagent"),
    vision: oneOfNumber(search.vision, VISIONS, 1),
  }),
  component: RoundPage,
})

function RoundPage() {
  const { round: id } = Route.useParams()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const data = useBenchmark()
  const round = data.rounds.find((row) => row.id === id)
  const runOf = (condition: Condition): RunRow | undefined =>
    data.runs.find((run) => run.round === id && run.condition === condition)
  const runs = { baseline: runOf("baseline"), holyagent: runOf("holyagent") }
  const pick: ReportPick = { condition: search.condition, vision: search.vision }
  const onPick = (next: ReportPick) =>
    void navigate({
      search: (previous) => ({ ...previous, condition: next.condition, vision: next.vision }),
      replace: true,
    })

  return (
    <div className="flex flex-col gap-8">
      <Activity mode={data.ready && round === undefined ? "visible" : "hidden"}>
        <div className="flex flex-col gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">No round called {id}</h1>
          <p className="text-ink-2">
            It is not among the recorded rounds.{" "}
            <OriginLink to="/" className="font-medium text-ink underline underline-offset-4">
              Back to the rounds
            </OriginLink>
          </p>
        </div>
      </Activity>
      <Activity mode={data.ready ? "hidden" : "visible"}>
        <div className="flex flex-col gap-3">
          <Block className="h-8 w-64" />
          <Block className="h-5 w-96 max-w-full" />
          <Block className="mt-6 h-64" />
        </div>
      </Activity>
      <Activity mode={round === undefined ? "hidden" : "visible"}>
        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <h1 className="text-2xl font-semibold tracking-tight">{id}</h1>
            <VerdictBadge verdict={round?.verdict ?? "unjudged"} />
          </div>
          <Activity mode={round?.invalid == null ? "hidden" : "visible"}>
            <p role="note" className="max-w-3xl rounded-xl border border-fail p-4 text-sm">
              <strong className="font-semibold">This round is invalid.</strong> {round?.invalid}
            </p>
          </Activity>
          <p className="text-sm text-ink-2">
            Started {round === undefined ? "" : formatWhen(round.startedAt)}.{" "}
            {round?.judge == null
              ? "No judge scored it."
              : `Scored by ${round.judge.kind} ${round.judge.id}.`}{" "}
            {round?.holyagent == null
              ? ""
              : `HolyAgent ${round.holyagent.version} at ${shortCommit(round.holyagent.commit)}.`}
          </p>
          <div className="flex flex-wrap gap-3">
            <OriginLink
              to="/compare"
              search={{ to: id }}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2">
              <IconGitCompare aria-hidden size={18} />
              Compare with another round
            </OriginLink>
            <OriginLink
              to="/evaluate/$round"
              params={{ round: id }}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2">
              <IconChecklist aria-hidden size={18} />
              Evaluate this round
            </OriginLink>
          </div>
        </header>

        <Tabs
          label="Parts of the round"
          value={search.tab}
          onValueChange={(tab) =>
            void navigate({
              search: (previous) => ({ ...previous, tab: oneOf(tab, TABS, "summary") }),
              replace: true,
            })
          }
          items={[
            {
              value: "summary",
              label: "Summary",
              icon: <IconListDetails aria-hidden size={18} />,
              panel: <Overview runs={runs} />,
            },
            {
              value: "judge",
              label: "Judge report",
              icon: <IconChecklist aria-hidden size={18} />,
              panel: (
                <JudgeReport
                  round={id}
                  run={runs[pick.condition]}
                  scores={data.judgeScores.filter((row) => row.round === id)}
                  notes={data.judgeNotes.filter((row) => row.round === id)}
                  pick={pick}
                  onPick={onPick}
                />
              ),
            },
            {
              value: "gates",
              label: "Gates",
              icon: <IconShieldCheck aria-hidden size={18} />,
              panel: <Gates runs={runs} />,
            },
            {
              value: "captures",
              label: "Captures",
              icon: <IconPhoto aria-hidden size={18} />,
              panel: <Captures runs={runs} pick={pick} onPick={onPick} />,
            },
          ]}
        />
      </Activity>
    </div>
  )
}
