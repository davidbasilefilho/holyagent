import { isAbsolute, join } from "node:path"

import { Clock, Effect, Schema } from "effect"

import { InvalidDraft } from "../domain/errors.ts"
import { goalsToSet } from "../domain/goal.ts"
import { parseDefinition } from "../domain/hillclimb-definition.ts"
import { skillDescription } from "../domain/hillclimb-skill.ts"
import {
  codexGoal,
  HILLCLIMB_SOFT_LIMIT,
  HillclimbDraftFields,
  HillclimbName,
  HillclimbPending,
  hillclimbRules,
  intentDraftOf,
  saveHillclimb,
  skillName,
  UnknownHillclimb,
} from "../domain/hillclimb.ts"
import { Text } from "../domain/primitives.ts"
import { readText } from "../state/files.ts"
import {
  harnessOf,
  materializeSkills,
  removeSkills,
  requireWritable,
  type SkillFile,
  skillFiles,
} from "../state/hillclimb-skills.ts"
import {
  type Approvals,
  type HillclimbPlace,
  readApprovals,
  readHillclimbs,
  type StoredHillclimb,
  updateHillclimbs,
} from "../state/hillclimbs.ts"
import { type Context, decode, withState } from "./context.ts"
import * as intent from "./intent.ts"

/** Strict operation inputs for the saved-hillclimb API. */
export const schemas = {
  /**
   * A hillclimb written out (the fields of `HillclimbDraft`), or `from`: the path of a definition
   * file to save it from (the frontend benchmark's is committed as benchmark/hillclimb.md). `force`
   * replaces a generated skill that was edited by hand.
   */
  save: Schema.Union([
    Schema.Struct({ ...HillclimbDraftFields, force: Schema.optionalKey(Schema.Boolean) }).check(
      hillclimbRules,
    ),
    Schema.Struct({ from: Text, force: Schema.optionalKey(Schema.Boolean) }),
  ]),
  list: Schema.Struct({}),
  show: Schema.Struct({ name: HillclimbName }),
  /** Approving needs the user's own words: the record's text becomes instructions a model follows. */
  approve: Schema.Struct({
    name: HillclimbName,
    userAnswer: Text,
    force: Schema.optionalKey(Schema.Boolean),
  }),
  remove: Schema.Struct({ name: HillclimbName, force: Schema.optionalKey(Schema.Boolean) }),
  start: Schema.Struct({ name: HillclimbName, force: Schema.optionalKey(Schema.Boolean) }),
} as const

const now = Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis).toISOString()))

/** Whether this clone approved exactly the bytes of the stored record. */
const isApproved = (approvals: Approvals, stored: StoredHillclimb): boolean =>
  approvals[stored.record.name]?.hash === stored.hash

/** The record named, else UnknownHillclimb with the names that exist. */
const find = (stored: ReadonlyArray<StoredHillclimb>, name: string) =>
  Effect.gen(function* () {
    const found = stored.find((item) => item.record.name === name)
    if (found === undefined)
      return yield* new UnknownHillclimb({ name, known: stored.map((item) => item.record.name) })
    return found
  })

/**
 * Where a command works, for the state functions: the work tree, the state folder and git's
 * environment.
 */
const placeOf = (context: Context, root: string, directory: string): HillclimbPlace => ({
  root,
  directory,
  env: context.env,
})

const view = (file: SkillFile) => ({ harness: file.harness, path: file.path, status: file.status })

/**
 * The warning that goes with a list or a save once more than {@link HILLCLIMB_SOFT_LIMIT}
 * hillclimbs are approved: every approved one is a skill whose description every session lists.
 */
const crowded = (approved: number): string | undefined =>
  approved > HILLCLIMB_SOFT_LIMIT
    ? `${approved} hillclimbs are approved on this clone; each is a skill whose description is listed in every session, which crowds the skill list past ${HILLCLIMB_SOFT_LIMIT}. Remove the ones no longer used with \`holyagent-cli hillclimb remove <name>\`.`
    : undefined

const approvedCount = (stored: ReadonlyArray<StoredHillclimb>, approvals: Approvals): number =>
  stored.filter((item) => isApproved(approvals, item)).length

/**
 * Reads a committed definition: a path from the work tree, or an absolute one for a file kept
 * elsewhere. What it holds is parsed and checked like any other input before anything is saved.
 */
const readDefinition = (root: string, path: string) =>
  Effect.gen(function* () {
    const file = isAbsolute(path) ? path : join(root, path)
    const text = yield* readText(file)
    if (text === undefined)
      return yield* new InvalidDraft({ message: `The definition ${path} does not exist` })
    return yield* parseDefinition(text)
  })

/**
 * What the caller of a host does next with a skill it just made: read it now, since a running
 * session lists it only from a later turn, and, for Claude Code, reload the skill list when it is
 * still missing. The path is the one the host's harness reads.
 */
const nextStep = (context: Context, files: ReadonlyArray<SkillFile>, name: string) => {
  const harness = harnessOf(context.host)
  const path = files.find((file) => file.harness === harness)?.path
  return path === undefined
    ? {}
    : {
        read: path,
        next:
          context.host === "claude"
            ? `Read ${path} now and follow it. Claude Code lists ${skillName(name)} from the next turn; if it is still missing from the skill list, ask the user to run /reload-skills.`
            : context.host === "pi"
              ? `Read ${path} now and follow it. HolyAgent reloads Pi's skills once this turn ends, so ${skillName(name)} is listed from the next turn.`
              : `Read ${path} now and follow it. Codex lists ${skillName(name)} from a later turn.`,
      }
}

/**
 * Saves a hillclimb on this clone, from fields or from a committed definition: validates it, writes
 * `hillclimbs/<name>.json` in the state folder (committed per the state mode), approves it here,
 * and generates its skill into `.claude/skills/` and `.agents/skills/`. Saving what is already
 * saved changes nothing; saving a changed one moves its revision. Refuses before writing anything
 * when a skill file it must replace was edited by hand (`force` replaces it) or is not generated.
 */
export const save = (context: Context, input: typeof schemas.save.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.save, input)
    const at = yield* now
    return yield* withState(
      context,
      "hillclimb.save",
      "create",
      ({ root, directory, resolved, authorize }) =>
        Effect.gen(function* () {
          const force = request.force === true
          const draft =
            "from" in request
              ? yield* readDefinition(root, request.from)
              : (({ force: _force, ...fields }) => fields)(request)
          const place = placeOf(context, root, directory)
          const result = yield* updateHillclimbs(
            place,
            (state) =>
              Effect.gen(function* () {
                const earlier = state.hillclimbs.find((item) => item.record.name === draft.name)
                const saved = saveHillclimb(draft, earlier?.record, at)
                yield* requireWritable(yield* skillFiles(root, saved.record), force)
                const reaffirmed =
                  !saved.changed && earlier !== undefined && !isApproved(state.approvals, earlier)
                return {
                  record: saved.record,
                  changed: saved.changed,
                  write: saved.changed
                    ? [{ record: saved.record, approval: { how: "saved" as const } }]
                    : [],
                  approve: reaffirmed
                    ? [{ name: draft.name, approval: { how: "saved" as const } }]
                    : [],
                }
              }),
            { resolved, authorize },
          )
          const made = yield* materializeSkills(root, context.env, result.record, force)
          const stored = yield* readHillclimbs(directory)
          const warning = crowded(approvedCount(stored, yield* readApprovals(place)))
          return {
            name: result.record.name,
            revision: result.record.revision,
            changed: result.changed,
            state: "approved",
            skills: made.files.map(view),
            skillChanged: made.changed,
            ...nextStep(context, made.files, result.record.name),
            ...(warning === undefined ? {} : { warning }),
          }
        }),
    )
  })

/**
 * Lists the saved hillclimbs with whether this clone approved each, the size of its generated
 * description (what every session pays to list it) and where its skill stands in this work tree.
 */
export const list = (context: Context, input: typeof schemas.list.Encoded) =>
  Effect.gen(function* () {
    yield* decode(schemas.list, input)
    return yield* withState(context, "hillclimb.list", "ifPresent", ({ root, directory }) =>
      Effect.gen(function* () {
        const stored = yield* readHillclimbs(directory)
        const approvals = yield* readApprovals(placeOf(context, root, directory))
        const rows = yield* Effect.forEach(stored, (item) =>
          Effect.gen(function* () {
            return {
              name: item.record.name,
              title: item.record.title,
              revision: item.record.revision,
              state: isApproved(approvals, item) ? "approved" : "pending",
              descriptionChars: skillDescription(item.record).length,
              skills: (yield* skillFiles(root, item.record)).map(view),
            }
          }),
        )
        const approved = approvedCount(stored, approvals)
        const warning = crowded(approved)
        return { hillclimbs: rows, approved, ...(warning === undefined ? {} : { warning }) }
      }),
    )
  })

/**
 * Shows one saved hillclimb in full: its record, whether this clone approved it, and where its
 * skills stand. A pending one says how to approve it, which starts with showing it to the user.
 */
export const show = (context: Context, input: typeof schemas.show.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.show, input)
    return yield* withState(context, "hillclimb.show", "ifPresent", ({ root, directory }) =>
      Effect.gen(function* () {
        const found = yield* find(yield* readHillclimbs(directory), request.name)
        const approved = isApproved(yield* readApprovals(placeOf(context, root, directory)), found)
        const { version: _version, ...record } = found.record
        return {
          ...record,
          state: approved ? "approved" : "pending",
          skills: (yield* skillFiles(root, found.record)).map(view),
          ...(approved
            ? {}
            : {
                next: `Show this to the user: its text becomes a skill the model follows. When they approve, run \`holyagent-cli hillclimb approve ${found.record.name} --user-answer "<their words>"\`.`,
              }),
        }
      }),
    )
  })

/**
 * Approves a record that came from another clone (or changed since): the user's own words are
 * recorded with the approval, and the skill is generated here. Approving what is approved already
 * only makes sure its skill exists in this work tree.
 */
export const approve = (context: Context, input: typeof schemas.approve.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.approve, input)
    return yield* withState(
      context,
      "hillclimb.approve",
      "ifPresent",
      ({ root, directory, resolved, authorize }) =>
        Effect.gen(function* () {
          const force = request.force === true
          const place = placeOf(context, root, directory)
          const result = yield* updateHillclimbs(
            place,
            (state) =>
              Effect.gen(function* () {
                const found = yield* find(state.hillclimbs, request.name)
                yield* requireWritable(yield* skillFiles(root, found.record), force)
                return {
                  record: found.record,
                  approve: isApproved(state.approvals, found)
                    ? []
                    : [
                        {
                          name: request.name,
                          approval: { how: "approved" as const, answer: request.userAnswer },
                        },
                      ],
                }
              }),
            { resolved, authorize },
          )
          const made = yield* materializeSkills(root, context.env, result.record, force)
          const warning = crowded(
            approvedCount(yield* readHillclimbs(directory), yield* readApprovals(place)),
          )
          return {
            name: result.record.name,
            revision: result.record.revision,
            state: "approved",
            skills: made.files.map(view),
            skillChanged: made.changed,
            ...nextStep(context, made.files, result.record.name),
            ...(warning === undefined ? {} : { warning }),
          }
        }),
    )
  })

/**
 * Removes a saved hillclimb: its record, this clone's approval and the generated skills of this
 * work tree. A skill that was edited by hand or is not generated stays and is reported (`force`
 * removes an edited one). Other work trees keep theirs until the next save or approve there.
 */
export const remove = (context: Context, input: typeof schemas.remove.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.remove, input)
    return yield* withState(
      context,
      "hillclimb.remove",
      "ifPresent",
      ({ root, directory, resolved, authorize }) =>
        Effect.gen(function* () {
          const { record } = yield* updateHillclimbs(
            placeOf(context, root, directory),
            (state) =>
              find(state.hillclimbs, request.name).pipe(
                Effect.map((found) => ({ record: found.record, remove: [request.name] })),
              ),
            { resolved, authorize },
          )
          const gone = yield* removeSkills(root, record, request.force === true)
          return {
            name: record.name,
            removed: gone.removed,
            kept: gone.kept,
            skillChanged: gone.removed.length > 0,
          }
        }),
    )
  })

/**
 * Starts a run of an approved hillclimb: makes sure its skill exists in this work tree and creates
 * an ordinary Intent whose objective and criteria come from the record (the user's criteria
 * verbatim, the additions with their why). On Codex it also prints the goal text to paste after
 * `/goal`, which runs the hillclimb persistently. Refuses a record this clone has not approved.
 */
export const start = (context: Context, input: typeof schemas.start.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.start, input)
    const found = yield* withState(context, "hillclimb.start", "ifPresent", ({ root, directory }) =>
      Effect.gen(function* () {
        const stored = yield* find(yield* readHillclimbs(directory), request.name)
        if (!isApproved(yield* readApprovals(placeOf(context, root, directory)), stored))
          return yield* new HillclimbPending({ name: request.name })
        const made = yield* materializeSkills(
          root,
          context.env,
          stored.record,
          request.force === true,
        )
        return {
          record: stored.record,
          made,
          stretched: yield* intent.requiresStretch(context.env, root),
        }
      }),
    )
    const created = yield* intent.create(context, intentDraftOf(found.record))
    const step = nextStep(context, found.made.files, found.record.name)
    const goals = goalsToSet(created.goal, found.stretched)
    const next =
      step.next === undefined || goals === undefined
        ? step
        : { ...step, next: `${step.next} After recording the baseline, ${goals}` }
    return {
      name: found.record.name,
      revision: found.record.revision,
      intent: { id: created.id, revision: created.revision },
      skills: found.made.files.map(view),
      skillChanged: found.made.changed,
      ...next,
      ...(context.host === "codex" && next.read !== undefined
        ? {
            goal: codexGoal(found.record, { intentId: created.id, skillPath: next.read }),
            goalNote:
              "Codex only: paste the goal after /goal (or /persistent where Persistent mode is available) to run the hillclimb to its stop rule. HolyAgent cannot turn the mode on.",
          }
        : {}),
    }
  })
