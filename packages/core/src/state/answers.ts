import { Context, Effect } from "effect"

import type { ResolvedSettings } from "./settings.ts"

/** Where a folder's repository is: its top-level folder and its git directory. */
export interface Repository {
  readonly top: string
  readonly common: string
}

/** What one command already learned from git about where its state is. */
export interface Answers {
  readonly repositories: Map<string, Repository>
  readonly settings: Map<string, ResolvedSettings>
}

/**
 * The answers of the command that is running. A command finds its state more than once, and each
 * git process it starts to ask again costs a few milliseconds, about 45 on Windows. The CLI gives
 * every command a new set; without one nothing is kept. Only the search for the state reads it: a
 * check that must see a change made meanwhile asks git.
 */
export const GitAnswers = Context.Reference<Answers | undefined>("holyagent/state/GitAnswers", {
  defaultValue: () => undefined,
})

/** Runs an effect with answers of its own, which end with it. */
export const withAnswers = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.suspend(() =>
    effect.pipe(
      Effect.provideService(GitAnswers, { repositories: new Map(), settings: new Map() }),
    ),
  )

/** The answer kept under `key`, else what `ask` finds, which is then kept unless it is undefined. */
export const remembered = <A, E, R, Found extends A | undefined>(
  pick: (answers: Answers) => Map<string, A>,
  key: string,
  ask: Effect.Effect<Found, E, R>,
) =>
  Effect.gen(function* () {
    const answers = yield* GitAnswers
    const kept = answers === undefined ? undefined : pick(answers)
    const known = kept?.get(key)
    if (known !== undefined) return known as Found & A
    const found = yield* ask
    if (found !== undefined) kept?.set(key, found)
    return found
  })

/** Drops the settings kept, once a command changed one or tried to. */
export const forgetSettings = Effect.map(GitAnswers, (answers) => answers?.settings.clear())
