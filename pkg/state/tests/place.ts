/**
 * Changes the place of the records, carries them, and changes hillclimbs and notes with the
 * JavaScript version, for `world.ts`. As a program, `place.ts <change> <input>` prints the answer
 * as `trial` does in Blood.
 */
import { Effect } from "effect"

import { makeContext } from "../../core/src/api/construct.ts"
import * as hillclimbs from "../../core/src/api/hillclimb.ts"
import * as intents from "../../core/src/api/intent.ts"
import { parseDefinition } from "../../core/src/domain/hillclimb-definition.ts"
import { skillDescription } from "../../core/src/domain/hillclimb-skill.ts"
import { codexGoal } from "../../core/src/domain/hillclimb.ts"
import { chooseStateMode } from "../../core/src/state/choose.ts"
import { readHillclimbs } from "../../core/src/state/hillclimbs.ts"
import { addNote, readNotes, removeNote } from "../../core/src/state/notes.ts"
import { syncState } from "../../core/src/state/sync.ts"
import {
  readStateBranch,
  readStateMode,
  resolveState,
  setStateBranch,
  setStateMode,
} from "../../core/src/state/tree.ts"
import { GitHubFailed } from "../../core/src/vcs/errors.ts"
import { GitHub } from "../../core/src/vcs/github.ts"

/** What a change gets: each one checks its own input. */
// oxlint-disable-next-line typescript/no-explicit-any
type Input = any
type Env = Readonly<Record<string, string | undefined>>

/** GitHub as the input says it answers. */
const github = (input: Input) =>
  GitHub.of({
    rest: () =>
      input.fork === undefined
        ? Effect.fail(
            new GitHubFailed({
              what: "GET",
              status: undefined,
              reason: input.failed ?? "GitHub was not asked",
            }),
          )
        : Effect.succeed({
            fork: input.fork,
            ...(input.private === undefined ? {} : { private: input.private }),
            ...(input.admin === undefined ? {} : { permissions: { admin: input.admin } }),
          }),
    view: () => Effect.die("no pull request is looked at here"),
  })

const ready = (made: Input, approved: number) => ({
  name: made.name,
  revision: made.revision,
  changed: made.changed ?? false,
  skillChanged: made.skillChanged,
  skills: made.skills,
  approved,
})

const apply = (name: string, input: Input, cwd: string, env: Env) =>
  Effect.gen(function* () {
    switch (name) {
      case "mode.set":
        return yield* setStateMode(cwd, env, input.mode, input.scope)
      case "mode.read":
        return yield* readStateMode(cwd, env)
      case "branch.set":
        return yield* setStateBranch(cwd, env, input.name, input.scope)
      case "branch.read":
        return yield* readStateBranch(cwd, env)
      case "make":
        return (yield* resolveState(cwd, env, "create")).directory
      case "make.kept":
        return (yield* resolveState(cwd, env, "ifPresent")).directory
      case "sync":
        return yield* syncState(cwd, env)
      case "choose": {
        const { kind, ...said } = yield* chooseStateMode(cwd, env, input.scope).pipe(
          Effect.provideService(GitHub, github(input)),
        )
        if (kind !== "ask") return { [kind]: said }
        const { recommend, guidanceFiles, ...question } = said as Input
        return {
          ask: {
            ...question,
            guidanceFiles: guidanceFiles ?? [],
            recommendsFirst: recommend === "first",
          },
        }
      }
      case "note.add": {
        const { home, ...note } = input
        const { id, text, ...rest } = yield* addNote({ HOLYAGENT_HOME: home }, note)
        const { path, project, intent, at } = rest
        return { id, text, path, project, intent, at }
      }
      case "note.list":
        return yield* readNotes({ HOLYAGENT_HOME: input.home })
      case "note.remove":
        return String(yield* removeNote({ HOLYAGENT_HOME: input.home }, input.id))
    }
    const context = yield* makeContext({
      cwd,
      env,
      host: "claude",
      authorize: () => true,
      workflowsAvailable: false,
    })
    const force = input.force === true ? { force: true } : {}
    const approved = hillclimbs.list(context, {}).pipe(Effect.map((all) => all.approved))
    switch (name) {
      case "hillclimb.save": {
        const draft = input.text === undefined ? input.draft : yield* parseDefinition(input.text)
        const made = yield* hillclimbs.save(context, { ...draft, ...force })
        return ready(made, yield* approved)
      }
      case "hillclimb.approve": {
        const made = yield* hillclimbs.approve(context, {
          name: input.name,
          userAnswer: input.answer,
          ...force,
        })
        return ready(made, yield* approved)
      }
      case "hillclimb.list": {
        const { directory } = yield* resolveState(cwd, env, "ifPresent")
        const stored = yield* readHillclimbs(directory)
        return (yield* hillclimbs.list(context, {})).hillclimbs.map((row, at) => ({
          name: row.name,
          revision: row.revision,
          approved: row.state === "approved",
          description: stored[at] === undefined ? "" : skillDescription(stored[at].record),
          skills: row.skills,
        }))
      }
      case "hillclimb.remove": {
        const gone = yield* hillclimbs.remove(context, { name: input.name, ...force })
        const harness = (path: string) => (path.startsWith(".claude") ? "claude" : "agents")
        return {
          removed: gone.removed,
          kept: gone.kept.map(({ path, reason }) => ({
            harness: harness(path),
            path,
            status: reason,
          })),
        }
      }
      case "hillclimb.start": {
        const made = yield* hillclimbs.start(context, { name: input.name, ...force })
        const { requirements } = yield* intents.show(context, { id: made.intent.id })
        return `${JSON.stringify(ready(made, yield* approved))} ${JSON.stringify(requirements)}`
      }
      case "hillclimb.goal": {
        const { directory } = yield* resolveState(cwd, env, "ifPresent")
        const found = (yield* readHillclimbs(directory)).find(
          ({ record }) => record.name === input.name,
        )
        if (found === undefined) throw new Error(`no hillclimb has the name ${input.name}`)
        return codexGoal(found.record, { intentId: input.intent, skillPath: input.path })
      }
      default:
        throw new Error(`no change has the name ${name}`)
    }
  })

/** Makes one change of the project at `cwd` and gives its answer: `done <what>` or `refused <why>`. */
export const placeChange = (name: string, input: Input, cwd: string, env: Env): Promise<string> =>
  Effect.runPromise(
    (apply(name, input, cwd, env) as Effect.Effect<unknown, Error>).pipe(
      Effect.map((said) => `done ${typeof said === "string" ? said : JSON.stringify(said)}`),
      Effect.catch((error) => Effect.succeed(`refused ${error.message}`)),
    ),
  )

if (import.meta.main) {
  const [name = "", input = "{}"] = process.argv.slice(2)
  process.stdout.write(
    `${await placeChange(name, JSON.parse(input), process.cwd(), process.env)}\n`,
  )
}
