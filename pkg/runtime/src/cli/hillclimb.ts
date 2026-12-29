import type { Context } from "@holyagent/core"
import * as hillclimb from "@holyagent/core/api/hillclimb.ts"
import { DEFAULT_CONFIG } from "@holyagent/core/domain/directive.ts"
import type { AgentHost } from "@holyagent/core/domain/host.ts"
import { screenExecution } from "@holyagent/core/setup/form.ts"
import { Effect } from "effect"

import { saveWithNotice } from "../native/hillclimb.ts"
import { booleanFlag, requiredFlag, stringFlag } from "./args.ts"
import { agentHostOf } from "./config.ts"
import { Usage } from "./errors.ts"
import type { Call, Command } from "./types.ts"
import { present } from "./views.ts"

/** The operation context of a CLI call: the CLI is the host's own authority, as for `intent`. */
const contextOf = (call: Call) =>
  Effect.gen(function* () {
    const host = yield* agentHostOf(call.env).pipe(Effect.orElseSucceed((): AgentHost => "claude"))
    return {
      cwd: call.cwd,
      env: call.env,
      host,
      authorize: () => true,
      execution: {
        ...DEFAULT_CONFIG,
        host,
        ...(host === "pi" ? screenExecution(call.env, call.cwd) : {}),
      },
    } satisfies Context
  })

/** The name of the hillclimb a command works on, its one positional argument. */
const nameOf = (call: Call) => call.args.positionals[0] ?? ""

/** `--force` as the optional field the operations take. */
const forced = (call: Call) => (booleanFlag(call.args, "force") ? { force: true } : {})

/**
 * The words recorded with an approval of a record from another clone. The command requires them and
 * keeps them as an audit trail; it cannot check that the user wrote them, so the flag is
 * honor-based, and saving identical content again to a pending record approves it without any
 * words. The protection is where approvals live: in the clone's git directory, which no checkout,
 * fetch or work commit can supply, so a record from elsewhere stays pending until a command on this
 * clone approves it.
 */
const userAnswer = (call: Call, name: string) =>
  Effect.gen(function* () {
    const answer = stringFlag(call.args, "user-answer")?.trim()
    if (answer === undefined || answer === "")
      return yield* new Usage({
        message:
          "Missing --user-answer: a hillclimb becomes a skill the model follows, so it is approved only with the user's approval",
        hint: `Run \`holyagent-cli hillclimb show ${name}\`, show it to the user, ask with your question tool, then pass their answer. Usage: holyagent-cli hillclimb approve <name> --user-answer <what the user answered>`,
      })
    return answer
  })

const DEFINITION_GRAMMAR =
  "the definition is Markdown: `# <title>`, then sections `## Name`, `## Use when`, `## Objective`, `## Criteria` (a list; nested `- kind:`, `- checks:`), `## Additions` (the same, with `- why: checkable|guardrail`), `## Checks` (`- k1: <what it judges>` with nested `- how: command|rubric|observation`, `- command:`, `- repeat:`, `- cost:`), `## Levers`, `## Frozen`, `## Stop` (`- no gain: <trials>`, `- ceiling:`) and `## Record` (a path in the repository); an unknown section or field is refused with its line, and so is a target or a stretch, which belong to each run"

const SKILL_NOTES: ReadonlyArray<string> = [
  "an approved hillclimb is generated as hillclimb-<name>/SKILL.md in .claude/skills/ (Claude Code) and .agents/skills/ (Pi and Codex) of the work tree, excluded from git through .git/info/exclude in every state mode; the output names the path to read now (`read`) and says when the session lists it",
  "a generated file records a hash of its own text: one edited by hand is refused (HillclimbSkillRefused) until --force replaces it, and a skill folder HolyAgent did not generate is never overwritten",
  "skillChanged: true means a skill file was written or removed, which a running Pi session picks up after a reload that HolyAgent's extension starts once the turn ends",
]

/** The `hillclimb` commands: saved, reusable hillclimbs that become skills. */
export const HILLCLIMB_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["hillclimb", "save"],
    usage: "hillclimb save --from <definition file> [--force]",
    summary:
      "Save a hillclimb from a definition file, approve it on this clone and generate its skill",
    notes: [
      `--from names a definition file (a path from the work tree, or absolute): ${DEFINITION_GRAMMAR}`,
      "a hillclimb is a reusable loop (objective, criteria with the checks that judge them, levers, what stays fixed, stop rule, where trials are recorded), not a run; `hillclimb start` makes a run, an ordinary Intent, from it. Saving what is saved changes nothing; a changed definition moves the revision",
      "the record lives in hillclimbs/<name>.json of the state folder, so the state mode decides how it travels: committed on the state branch (branch), with the work (work), or not at all (local; also while the mode is unset, which adds a notice)",
      "saving here approves the record on this clone; a record that arrives from another clone is listed as pending and becomes a skill only after `hillclimb approve`",
      "a warning appears while more than 20 hillclimbs are approved, because each is a skill whose description every session lists",
      ...SKILL_NOTES,
    ],
    flags: { from: "string", force: "boolean" },
    positionals: 0,
    state: "create",
    core: true,
    run: (call) =>
      Effect.gen(function* () {
        const from = yield* requiredFlag(
          call.args,
          "from",
          "hillclimb save --from <definition file> [--force]",
        )
        return present(yield* saveWithNotice(yield* contextOf(call), { from, ...forced(call) }))
      }),
  },
  {
    path: ["hillclimb", "list"],
    usage: "hillclimb list",
    summary:
      "List the saved hillclimbs: approved or pending on this clone, the size of each description and where each skill stands",
    notes: [
      "pending: the record came from another clone or changed since this clone saved or approved it; no skill exists for it here until `hillclimb approve`",
      "descriptionChars is what every session pays to list the skill; a warning appears past 20 approved hillclimbs",
    ],
    flags: {},
    positionals: 0,
    core: true,
    run: (call) =>
      contextOf(call).pipe(
        Effect.flatMap((context) => hillclimb.list(context, {})),
        // Kept whole, so an empty list shows as one.
        Effect.map((found) => ({ ...found })),
      ),
  },
  {
    path: ["hillclimb", "show"],
    usage: "hillclimb show <name>",
    summary: "Show one saved hillclimb in full, whether this clone approved it, and its skills",
    notes: [
      "show a pending hillclimb to the user before approving it: its text becomes a skill the model follows",
    ],
    flags: {},
    positionals: 1,
    core: true,
    run: (call) =>
      contextOf(call).pipe(
        Effect.flatMap((context) => hillclimb.show(context, { name: nameOf(call) })),
        Effect.map((found) => present(found)),
      ),
  },
  {
    path: ["hillclimb", "approve"],
    usage: "hillclimb approve <name> --user-answer <what the user answered> [--force]",
    summary:
      "Approve a hillclimb that came from another clone, with the user's answer, and generate its skill here",
    notes: [
      "the user's answer is recorded with the approval; without it the command refuses, since the record's text becomes instructions the model follows",
      "approving what is approved already only makes sure its skill exists in this work tree, which is also how another work tree of the clone gets it",
      ...SKILL_NOTES,
    ],
    flags: { "user-answer": "string", force: "boolean" },
    positionals: 1,
    state: "ifPresent",
    core: true,
    run: (call) =>
      Effect.gen(function* () {
        const name = nameOf(call)
        const answer = yield* userAnswer(call, name)
        return present(
          yield* hillclimb.approve(yield* contextOf(call), {
            name,
            userAnswer: answer,
            ...forced(call),
          }),
        )
      }),
  },
  {
    path: ["hillclimb", "remove"],
    usage: "hillclimb remove <name> [--force]",
    summary:
      "Remove a saved hillclimb: its record, this clone's approval and the generated skills of this work tree",
    notes: [
      "a generated skill edited by hand, or a skill folder HolyAgent did not generate, stays and is listed under kept; --force removes an edited generated one",
      "other work trees of the clone keep their generated skills until `hillclimb approve` or `hillclimb save` runs there",
    ],
    flags: { force: "boolean" },
    positionals: 1,
    core: true,
    run: (call) =>
      contextOf(call).pipe(
        Effect.flatMap((context) =>
          hillclimb.remove(context, { name: nameOf(call), ...forced(call) }),
        ),
        Effect.map((gone) => present(gone)),
      ),
  },
  {
    path: ["hillclimb", "start"],
    usage: "hillclimb start <name> [--force]",
    summary:
      "Start a run of an approved hillclimb: create an Intent from its criteria and name the skill to read",
    notes: [
      "the Intent is an ordinary one: the objective, the user's criteria, whole and not quoted, and the additions with their why; enter the starting state with `intent baseline` and close it with `intent close` once each criterion has evidence against the baseline",
      "refuses a hillclimb this clone has not approved (HillclimbPending); makes sure the skill exists in this work tree first",
      "on Codex the output carries `goal`: the persistent goal text, within Codex's 4000-character limit, to paste after /goal; HolyAgent cannot turn the mode on, and no other host gets a goal",
      ...SKILL_NOTES,
    ],
    flags: { force: "boolean" },
    positionals: 1,
    state: "create",
    core: true,
    run: (call) =>
      contextOf(call).pipe(
        Effect.flatMap((context) =>
          hillclimb.start(context, { name: nameOf(call), ...forced(call) }),
        ),
        Effect.map((started) => present(started)),
      ),
  },
]
