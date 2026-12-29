import { rm } from "node:fs/promises"

import { Clock, Effect, Schema } from "effect"

import type { Env } from "../config/environment.ts"
import { loadConfig, readConfigFile } from "../config/load.ts"
import { userConfigFile } from "../config/user-file.ts"
import { FinishedPartWaits, ShipRequired, VersionRefused } from "../domain/errors.ts"
import { BaselineInput, GoalDraftFields, goalsToSet } from "../domain/goal.ts"
import { IntentId, newId } from "../domain/ids.ts"
import {
  closeIntent,
  createIntent,
  IntentClosing,
  IntentDraft,
  IntentUpdate,
  recordBaseline,
  reopenIntent,
  updateIntent,
} from "../domain/intent.ts"
import { asRecordText } from "../domain/portable-text.ts"
import { findIntent, requireOpen } from "../domain/project.ts"
import { isRelease } from "../domain/ship.ts"
import { sumUsage } from "../domain/usage.ts"
import { artifactFile } from "../state/artifacts.ts"
import { io } from "../state/files.ts"
import { stateDirectory } from "../state/layout.ts"
import { statusTime } from "../state/status-time.ts"
import { type Context, decode, resolveIntent, withState } from "./context.ts"

/** Strict operation inputs for the Intent API. */
export const schemas = {
  create: Schema.Struct({
    objective: IntentDraft.fields.objective,
    requirements: IntentDraft.fields.requirements,
    ship: IntentDraft.fields.ship,
    ...GoalDraftFields,
  }),
  show: Schema.Struct({ id: Schema.optionalKey(IntentId) }),
  list: Schema.Struct({}),
  update: Schema.Struct({
    ...IntentUpdate.fields,
    id: Schema.optionalKey(IntentId),
    material: Schema.optionalKey(Schema.Boolean),
    /** Lets a new requirement into an Intent with a finished part, where that is refused. */
    personInsists: Schema.optionalKey(Schema.Boolean),
  }),
  baseline: Schema.Struct({ ...BaselineInput.fields, id: Schema.optionalKey(IntentId) }),
  close: IntentClosing,
  reopen: Schema.Struct({ id: Schema.optionalKey(IntentId) }),
  use: Schema.Struct({ id: IntentId }),
} as const

const now = Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis).toISOString()))

/**
 * Whether the project requires a ship timing (`intents.requireShip`, off by default): the setting
 * of the project's `.holyagent/config.json` over the user's file, read for the project at `root`. A
 * config that cannot be read or decoded counts as not requiring one, so an unrelated broken setting
 * never blocks Intent work; the commands that own the config report it.
 */
export const requiresShip = (env: Env, root: string) =>
  loadConfig({ projectDirectories: [stateDirectory(root)], env }).pipe(
    Effect.map((config) => config.intents.requireShip),
    Effect.orElseSucceed(() => false),
  )

/**
 * Whether every hillclimb run gets a stretch beside its target (`intents.requireStretch`, off by
 * default), read as {@link requiresShip} is.
 */
export const requiresStretch = (env: Env, root: string) =>
  loadConfig({ projectDirectories: [stateDirectory(root)], env }).pipe(
    Effect.map((config) => config.intents.requireStretch),
    Effect.orElseSucceed(() => false),
  )

/**
 * Whether the person keeps versions small (`intents.smallVersions`, off by default). Only their own
 * file is read, since no project decides it; one that cannot be read counts as off.
 */
export const keepsVersionsSmall = (env: Env) =>
  readConfigFile(userConfigFile(env)).pipe(
    Effect.map((config) => config?.intents?.smallVersions === true),
    Effect.orElseSucceed(() => false),
  )

/** Fails with {@link VersionRefused} for a release where versions are kept small. */
const refuseRelease = (env: Env, ship: string | null | undefined) =>
  Effect.gen(function* () {
    if (typeof ship === "string" && isRelease(ship) && (yield* keepsVersionsSmall(env)))
      return yield* new VersionRefused()
  })

/**
 * Creates and selects a new Intent. A project that requires a ship timing refuses one without it
 * with {@link ShipRequired}, and where versions are kept small a release is refused.
 */
export const create = (context: Context, input: typeof schemas.create.Encoded) =>
  Effect.gen(function* () {
    const draft = yield* decode(schemas.create, input)
    const id = yield* newId("intent")
    const at = yield* now
    return yield* withState(context, "intent.create", "create", ({ root, update }) =>
      Effect.gen(function* () {
        if (draft.ship === undefined && (yield* requiresShip(context.env, root)))
          return yield* new ShipRequired({ action: "create" })
        yield* refuseRelease(context.env, draft.ship)
        return yield* update(({ project }) =>
          createIntent(project, { ...asRecordText(draft, context.env, root), id, now: at }).pipe(
            Effect.map((change) => ({ ...change, activeIntent: id })),
          ),
        ).pipe(Effect.map(({ intent }) => intent))
      }),
    )
  })

/** Reads an Intent by id or the unambiguous active Intent. */
export const show = (context: Context, input: typeof schemas.show.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.show, input)
    return yield* withState(context, "intent.show", "ifPresent", ({ read, directory }) =>
      Effect.gen(function* () {
        const snapshot = yield* read(directory)
        const found =
          request.id === undefined
            ? yield* resolveIntent(snapshot)
            : yield* findIntent(snapshot.project, request.id)
        const spend = sumUsage(
          snapshot.project.assignments.filter((row) => row.intentId === found.id),
        )
        const statusAt = yield* statusTime(directory, found)
        return {
          ...found,
          links: snapshot.links,
          ...(spend === undefined ? {} : { spend }),
          ...(statusAt === undefined ? {} : { statusAt }),
        }
      }),
    )
  })

/** Lists recorded Intents and the selected active id. */
export const list = (context: Context, input: typeof schemas.list.Encoded) =>
  Effect.gen(function* () {
    yield* decode(schemas.list, input)
    return yield* withState(context, "intent.list", "ifPresent", ({ read, directory }) =>
      read(directory).pipe(
        Effect.flatMap((snapshot) =>
          resolveIntent(snapshot).pipe(
            Effect.map((current) => ({
              intents: snapshot.project.intents,
              activeIntent: current.id,
            })),
            Effect.orElseSucceed(() => ({
              intents: snapshot.project.intents,
              activeIntent: undefined,
            })),
          ),
        ),
      ),
    )
  })

/** The Intent named by `id`, else the active one. */
const named = (snapshot: Parameters<typeof resolveIntent>[0], id: string | undefined) =>
  Effect.gen(function* () {
    return id === undefined
      ? yield* resolveIntent(snapshot)
      : yield* findIntent(snapshot.project, id)
  })

/** The list edits of an update; an item to remove keeps its exact stored text, old paths included. */
const editsAsRecordText = (
  {
    editStatus,
    editRequirements,
    editAssumptions,
  }: Pick<IntentUpdate, "editStatus" | "editRequirements" | "editAssumptions">,
  env: Env,
  root: string,
) => {
  const edit = <E extends NonNullable<IntentUpdate["editRequirements"]>>(given: E): E => ({
    ...asRecordText(given, env, root),
    ...(given.remove === undefined ? {} : { remove: given.remove }),
  })
  return {
    ...(editStatus === undefined ? {} : { editStatus: edit(editStatus) }),
    ...(editRequirements === undefined ? {} : { editRequirements: edit(editRequirements) }),
    ...(editAssumptions === undefined ? {} : { editAssumptions: edit(editAssumptions) }),
  }
}

/**
 * Updates the Intent named by `id`, else the active one, advancing the revision for material
 * changes. A project that requires a ship timing refuses to clear it with {@link ShipRequired}.
 * Where versions are kept small, a release is refused, and so is a new requirement for an Intent
 * with a finished part, unless the person insists.
 */
export const update = (context: Context, input: typeof schemas.update.Encoded) =>
  Effect.gen(function* () {
    const { id, personInsists, ...request } = yield* decode(schemas.update, input)
    return yield* withState(context, "intent.update", "ifPresent", ({ root, update: apply }) =>
      Effect.gen(function* () {
        if (request.ship === null && (yield* requiresShip(context.env, root)))
          return yield* new ShipRequired({ action: "clear" })
        yield* refuseRelease(context.env, request.ship)
        const guarded =
          (request.requirements ?? request.editRequirements?.add ?? []).length > 0 &&
          personInsists !== true &&
          (yield* keepsVersionsSmall(context.env))
        const written = {
          ...asRecordText(request, context.env, root),
          ...editsAsRecordText(request, context.env, root),
        }
        return yield* apply((snapshot) =>
          Effect.gen(function* () {
            const current = yield* named(snapshot, id)
            const change = yield* updateIntent(snapshot.project, current.id, {
              ...written,
              material: request.material ?? false,
            })
            // A list given whole may have other words for its items, so only a longer one adds.
            const adds =
              request.requirements === undefined ||
              request.requirements.length > current.requirements.length
            const hasFinishedPart = snapshot.project.assignments.some(
              (row) => row.intentId === current.id && row.state === "Succeeded",
            )
            if (guarded && adds && hasFinishedPart) return yield* new FinishedPartWaits()
            return change
          }),
        ).pipe(Effect.map(({ intent }) => intent))
      }),
    )
  })

/**
 * Records the baseline of the goal of the Intent named by `id`, else the active one. Beside the
 * Intent it says whether runs get a stretch and which goals to set now.
 */
export const baseline = (context: Context, input: typeof schemas.baseline.Encoded) =>
  Effect.gen(function* () {
    const { id, ...request } = yield* decode(schemas.baseline, input)
    const at = yield* now
    return yield* withState(context, "intent.baseline", "ifPresent", ({ root, update: apply }) =>
      apply((snapshot) =>
        Effect.gen(function* () {
          const current = yield* named(snapshot, id)
          return yield* recordBaseline(
            snapshot.project,
            current.id,
            asRecordText(request, context.env, root),
            at,
          )
        }),
      ).pipe(
        Effect.flatMap(({ intent }) =>
          Effect.gen(function* () {
            const stretched = yield* requiresStretch(context.env, root)
            const goals = goalsToSet(intent.goal, stretched)
            return {
              ...intent,
              stretch: stretched ? ("on" as const) : ("off" as const),
              ...(goals === undefined ? {} : { next: `Now ${goals}` }),
            }
          }),
        ),
      ),
    )
  })

/** Closes the active Intent and optionally drops its open work. */
export const close = (context: Context, input: typeof schemas.close.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.close, input)
    const at = yield* now
    return yield* withState(
      context,
      "intent.close",
      "ifPresent",
      ({ root, directory, update: apply }) =>
        Effect.gen(function* () {
          const unremoved: Array<string> = []
          const change = yield* apply(
            (snapshot) =>
              resolveIntent(snapshot).pipe(
                Effect.flatMap((current) =>
                  closeIntent(
                    snapshot.project,
                    snapshot.specialists,
                    current.id,
                    asRecordText(request, context.env, root),
                    at,
                  ).pipe(
                    Effect.map((closed) => ({
                      ...closed,
                      owned: snapshot.project.assignments
                        .filter((row) => row.intentId === current.id)
                        .map((row) => row.id),
                    })),
                  ),
                ),
              ),
            (closed) =>
              Effect.forEach(closed.owned, (id) =>
                Effect.forEach(["briefs", "reports"] as const, (kind) =>
                  artifactFile(context.env, root, directory, kind, id).pipe(
                    Effect.flatMap((path) =>
                      io(path, () => rm(path, { force: true })).pipe(
                        Effect.catch((error) =>
                          Effect.sync(() => {
                            unremoved.push(error.message)
                          }),
                        ),
                      ),
                    ),
                  ),
                ),
              ).pipe(Effect.asVoid),
          )
          return { ...change, unremoved }
        }),
    )
  })

/** Reopens an Intent and makes it active. */
export const reopen = (context: Context, input: typeof schemas.reopen.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.reopen, input)
    return yield* withState(context, "intent.reopen", "ifPresent", ({ update: apply }) =>
      apply((snapshot) =>
        Effect.gen(function* () {
          const id = request.id ?? snapshot.activeIntent
          if (id === undefined) return yield* new NoReopenTarget({ reason: "missing" })
          return { ...(yield* reopenIntent(snapshot.project, id)), activeIntent: id }
        }),
      ).pipe(Effect.map(({ intent }) => intent)),
    )
  })

import { Data } from "effect"
/** No explicit or active Intent was provided for reopening. */
export class NoReopenTarget extends Data.TaggedError("NoReopenTarget")<{
  readonly reason: "missing"
}> {
  /** The description shown to the user. */
  override get message() {
    return "No Intent is in use, so there is none to reopen"
  }
}

/** Selects an open Intent for this worktree. */
export const use = (context: Context, input: typeof schemas.use.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.use, input)
    return yield* withState(context, "intent.use", "ifPresent", ({ update: apply }) =>
      apply(({ project }) =>
        Effect.gen(function* () {
          const found = yield* findIntent(project, request.id)
          yield* requireOpen(found)
          return { intent: found, activeIntent: found.id }
        }),
      ).pipe(Effect.map(({ intent }) => intent)),
    )
  })
