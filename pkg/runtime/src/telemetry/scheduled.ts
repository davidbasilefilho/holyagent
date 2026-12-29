import { existsSync } from "node:fs"

import { Effect } from "effect"

import { collectingHost, collectSessions, SCHEDULED_SECONDS } from "./collect.ts"
import { HARNESSES, type Harness, telemetryFolder } from "./folder.ts"
import { optedOut } from "./record.ts"
import { sync, TelemetryFailed } from "./repository.ts"
import { reconcileSchedule, type ScheduleOutcome } from "./schedule.ts"
import { telemetryAutosync, telemetryEnabled } from "./setting.ts"

type Env = Readonly<Record<string, string | undefined>>

/** What one harness's repository did in a scheduled run. */
export interface ScheduledHarness {
  readonly harness: Harness
  /** The sync's own result, or why it failed. */
  readonly result: "synced" | "failed"
  readonly detail?: string
}

/** What a scheduled run did: each repository it synced and what happened to the job. */
export interface ScheduledRun {
  readonly synced: ReadonlyArray<ScheduledHarness>
  /** What came of reading the sessions first, in one line; undefined when none are to be read. */
  readonly sessions?: string
  readonly schedule: ScheduleOutcome
}

/**
 * The run the machine's job starts (`telemetry scheduled`): syncs the telemetry repository of every
 * harness that has `telemetry.autosync` on and a telemetry folder on this machine, so one job
 * serves Claude Code, Pi and Codex, then keeps the job as the settings say (see
 * `reconcileSchedule`, which re-registers it for a changed `telemetry.syncInterval` and takes it
 * away when no harness wants it any more). A harness whose `telemetry.enable` is false in the user
 * config, like one whose environment opts out, is left out whatever its `telemetry.autosync` says:
 * the job's own environment is the scheduler's bare one and carries no opt-out, so the config is
 * where a person turns telemetry off for it. A repository whose sync fails does not stop the
 * others; the run fails with {@link TelemetryFailed} after the last one, naming each, and the
 * outcome of each stays in its folder for `telemetry` to show. `script` is the CLI bundle that
 * runs, which places the Claude Code folder (see `telemetryFolder`). The sessions of every host are
 * read once, before the repository that they go to is synced (see `collectSessions`), so that they
 * leave with it; one that cannot be read holds no sync back.
 */
export const scheduledRun = (
  env: Env,
  script: string,
): Effect.Effect<ScheduledRun, TelemetryFailed> =>
  Effect.gen(function* () {
    const synced: ScheduledHarness[] = []
    let sessions: string | undefined
    const collecting = yield* collectingHost(env, script)
    for (const harness of HARNESSES) {
      const scoped = { ...env, HOLYAGENT_HOST: harness }
      const folder = telemetryFolder(harness, scoped, script)
      if (
        optedOut(scoped) ||
        !existsSync(folder) ||
        !(yield* telemetryEnabled(scoped, harness)) ||
        !(yield* telemetryAutosync(scoped, harness))
      )
        continue
      if (harness === collecting)
        sessions = yield* collectSessions(env, SCHEDULED_SECONDS, script).pipe(
          Effect.catch((error) => Effect.succeed(error.message)),
        )
      const done = yield* Effect.result(sync(folder, scoped))
      synced.push(
        done._tag === "Success"
          ? { harness, result: "synced" }
          : { harness, result: "failed", detail: done.failure.message },
      )
    }
    const schedule = yield* reconcileSchedule(env, { bootstrap: false })
    const failures = synced.filter(({ result }) => result === "failed")
    if (failures.length > 0)
      return yield* new TelemetryFailed({
        step: "sync",
        detail: failures.map(({ harness, detail }) => `${harness}: ${detail}`).join("; "),
      })
    return {
      synced,
      schedule,
      ...(sessions === undefined ? {} : { sessions }),
    } satisfies ScheduledRun
  })
