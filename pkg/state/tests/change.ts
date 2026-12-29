/**
 * Changes records with the JavaScript version, for `both.test.ts`. As a program, `change.ts
 * <change> <input> [times]` prints a line for each answer, as `trial` does in Blood.
 */
import { Clock, Effect } from "effect"

import * as assignments from "../../core/src/api/assignment.ts"
import { makeContext } from "../../core/src/api/construct.ts"
import { type Capability, resolveIntent, withState } from "../../core/src/api/context.ts"
import * as intents from "../../core/src/api/intent.ts"
import { accept } from "../../core/src/domain/acceptance.ts"
import type { Assignment } from "../../core/src/domain/assignment.ts"
import { addAssignmentCouncilStep, addIntentCouncilStep } from "../../core/src/domain/council.ts"
import { closeAssignment, raiseTier, record } from "../../core/src/domain/lifecycle.ts"
import { recordSwapper } from "../../core/src/domain/portable-text.ts"
import {
  parkIntent,
  resumeIntent,
  snoozeAssignment,
  snoozeIntent,
} from "../../core/src/domain/reminder.ts"
import type { Snapshot, StateChange } from "../../core/src/state/store.ts"
import { recordBranch, recordPull } from "../../core/src/vcs/record.ts"

/** What a change gets: each one checks its own input. */
// oxlint-disable-next-line typescript/no-explicit-any
type Input = any
type Env = Readonly<Record<string, string | undefined>>

const OUTCOMES: Record<string, Assignment["state"]> = {
  success: "Succeeded",
  failure: "Failed",
  errored: "Failed",
  interrupted: "Cancelled",
  stopped: "Cancelled",
}

const apply = (name: string, input: Input, cwd: string, env: Env) =>
  Effect.gen(function* () {
    const context = yield* makeContext({
      cwd,
      env,
      host: "claude",
      authorize: () => true,
      workflowsAvailable: false,
    })
    const now = new Date(yield* Clock.currentTimeMillis).toISOString()
    const rule = <A extends StateChange, E>(
      transition: (
        snapshot: Snapshot,
        id: string,
        say: (text: string) => string,
        neutral: (text: string) => string,
      ) => Effect.Effect<A, E>,
    ) =>
      withState(context, name as Capability, "ifPresent", ({ root, update }) =>
        update((snapshot, reports) =>
          Effect.gen(function* () {
            const id: string =
              input.id ?? (name.startsWith("intent.") ? (yield* resolveIntent(snapshot)).id : "")
            return yield* transition(snapshot, id, recordSwapper(env, root), reports.neutral)
          }),
        ),
      ).pipe(
        Effect.map((change) => {
          const { intent, assignment } = change as {
            intent?: { id: string }
            assignment?: { id: string }
          }
          return (intent ?? assignment)?.id
        }),
      )
    const acceptance = (
      draft: Input,
      say: (text: string) => string,
      neutral: (text: string) => string,
    ) => ({
      rationale: say(draft.rationale),
      criteria: (draft.criteria ?? []).map((row: Input) => ({
        ...row,
        support: neutral(say(row.support)),
      })),
      evidence: (draft.evidence ?? []).map((row: Input) => ({
        ...row,
        support: neutral(say(row.support)),
      })),
      ...(draft.goal === undefined
        ? {}
        : {
            goal: draft.goal.map((row: Input) => ({ ...row, support: neutral(say(row.support)) })),
          }),
      ...(draft.carryForward === undefined ? {} : { carryForward: draft.carryForward }),
    })
    const linked = (link: typeof recordBranch | typeof recordPull) =>
      withState(context, "vcs.commit", "ifPresent", ({ directory, update }) =>
        link({ directory, update }, input),
      ).pipe(
        Effect.flatMap((done) =>
          "intent" in done
            ? Effect.succeed(done.intent)
            : Effect.fail({ message: done.unrecorded }),
        ),
      )
    switch (name) {
      case "intent.create":
      case "intent.update":
      case "intent.baseline":
      case "intent.use":
      case "intent.reopen": {
        const act = intents[name.slice(7) as "create"]
        return (yield* act(context, input)).id
      }
      case "intent.close":
        return (yield* intents.close(context, input)).intent.id
      case "intent.snooze":
        return yield* rule(({ project }, id) =>
          snoozeIntent(project, id, { stops: input.stops, userAnswer: input.userAnswer }, now),
        )
      case "intent.park":
        return yield* rule(({ project }, id) =>
          parkIntent(project, id, { reason: input.reason, userAnswer: input.userAnswer }, now),
        )
      case "intent.resume":
        return yield* rule(({ project }, id) => resumeIntent(project, id))
      case "intent.council":
        return yield* rule(({ project }, id, _say, neutral) =>
          addIntentCouncilStep(project, id, {
            ...input.step,
            result: neutral(input.step.result),
          }),
        )
      case "assignment.create":
      case "assignment.update":
      case "assignment.start": {
        const act = assignments[name.slice(11) as "create"]
        return (yield* act(context, input)).id
      }
      case "assignment.dispatch":
        yield* assignments.dispatch(context, input)
        return input.id
      case "assignment.record":
        return yield* rule(({ project, specialists }, id) =>
          record(
            project,
            specialists,
            id,
            input.launch === undefined ? { launched: false } : { launched: true, ...input.launch },
          ),
        )
      case "assignment.raise":
        return yield* rule(({ project }, id) => raiseTier(project, id, { reason: input.reason }))
      case "assignment.close":
        return yield* rule(({ project, specialists }, id, say, neutral) => {
          const said = neutral(say(input.report ?? ""))
          const result = said === "" ? input.outcome : `${input.outcome}: ${said}`
          return closeAssignment(
            project,
            specialists,
            id,
            {
              outcome: OUTCOMES[input.outcome] as "Succeeded",
              result: input.outcome === "success" ? said : result,
              ...(input.accept === undefined
                ? {}
                : { accept: acceptance(input.accept, say, neutral) }),
              ...(input.usage === undefined ? {} : { usage: input.usage }),
            },
            now,
          )
        })
      case "assignment.accept":
        return yield* rule(({ project }, id, say, neutral) =>
          accept(project, id, acceptance(input.draft, say, neutral)),
        )
      case "assignment.snooze":
        return yield* rule(({ project }, id) =>
          snoozeAssignment(project, id, { stops: input.stops, userAnswer: input.userAnswer }, now),
        )
      case "assignment.council":
        return yield* rule(({ project }, id, _say, neutral) =>
          addAssignmentCouncilStep(project, id, {
            ...input.step,
            result: neutral(input.step.result),
          }),
        )
      case "commit":
        return yield* linked(recordBranch)
      case "pull":
        return yield* linked(recordPull)
      default:
        throw new Error(`no change has the name ${name}`)
    }
  })

/** Makes one change of the project at `cwd` and gives its answer: `done <id>` or `refused <why>`. */
export const change = (name: string, input: Input, cwd: string, env: Env): Promise<string> =>
  Effect.runPromise(
    apply(name, input, cwd, env).pipe(
      Effect.map((id) => `done ${id}`),
      Effect.catch((error) => Effect.succeed(`refused ${(error as Error).message}`)),
    ),
  )

if (import.meta.main) {
  const [name = "", input = "{}", times = "1"] = process.argv.slice(2)
  for (let i = 0; i < Number(times); i++)
    process.stdout.write(
      `${await change(name, JSON.parse(input.replaceAll("#", String(i))), process.cwd(), process.env)}\n`,
    )
}
