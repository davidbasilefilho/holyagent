import { existsSync } from "node:fs"
import { dirname, join } from "node:path"

import { sharedMachineFile } from "./machine.ts"

type Env = Readonly<Record<string, string | undefined>>

/**
 * The user-level telemetry folder, `telemetry` in the `.holyagent` folder of the user's home beside
 * the shared machine id: where the scheduled job's launcher and the records of the schedule live,
 * apart from every harness's repository. Undefined when the environment names no home.
 */
export const userTelemetryFolder = (env: Env): string | undefined => {
  const machine = sharedMachineFile(env)
  return machine === undefined ? undefined : dirname(machine)
}

/** The file of the user-level telemetry folder that says this home belongs to a cloud container. */
export const CLOUD_FILE = "cloud.json"

/**
 * Whether this process runs in a cloud container, where nothing runs a machine's scheduler and the
 * container is lost with the session, so records leave from the end of a turn and from a loop (see
 * `recordRun`). A claude.ai cloud session says so itself (`CLAUDE_CODE_REMOTE=true`). Codex Cloud
 * documents no signal a process can use and setup never infers it, so its environment's setup line
 * (`setup codex --cloud`) saves {@link CLOUD_FILE}, which the container keeps. A small existence
 * check, no process.
 */
export const inCloud = (env: Env): boolean => {
  if (env["CLAUDE_CODE_REMOTE"] === "true") return true
  const folder = userTelemetryFolder(env)
  return folder !== undefined && existsSync(join(folder, CLOUD_FILE))
}
