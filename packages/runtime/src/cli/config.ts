import { executionConfig, workflowAvailability } from "@holyagent/core"
import { AGENT_HOSTS, type AgentHost } from "@holyagent/core/domain/host.ts"
import { Effect, Schema } from "effect"

import { Usage } from "./errors.ts"
import type { Host } from "./types.ts"

/** Environment variable naming the trusted CLI host. */
export const HOST_VARIABLE = "HOLYAGENT_HOST"
/** Environment variable explicitly selecting workflow availability. */
export const WORKFLOWS_VARIABLE = "HOLYAGENT_WORKFLOWS"

/** The hosts as a sentence list: `claude, pi or codex`. */
const hostList = `${AGENT_HOSTS.slice(0, -1).join(", ")} or ${AGENT_HOSTS.at(-1)}`

/** Resolves the host named by the CLI environment. */
export const agentHostOf = (env: Host["env"]) => {
  const value = env[HOST_VARIABLE]?.trim()
  return value === undefined || value === ""
    ? Effect.succeed<AgentHost>("claude")
    : Schema.decodeUnknownEffect(Schema.Literals(AGENT_HOSTS))(value).pipe(
        Effect.mapError(
          () =>
            new Usage({
              message: `${HOST_VARIABLE} must be ${hostList}, not "${value}"`,
              hint: `Unset ${HOST_VARIABLE} for the default of claude.`,
            }),
        ),
      )
}

/** Reads workflow availability through the shared configuration logic. */
export const workflowsAvailable = (env: Host["env"], root: string) =>
  Effect.gen(function* () {
    // An explicit setting decides without the host, except under Codex, which has no workflows.
    const host =
      env[WORKFLOWS_VARIABLE]?.trim() && env[HOST_VARIABLE]?.trim() !== "codex"
        ? "claude"
        : yield* agentHostOf(env)
    return yield* workflowAvailability({ env, host }, root).pipe(
      Effect.mapError(
        (error) =>
          new Usage({
            message: error.message,
            hint: `Unset ${WORKFLOWS_VARIABLE} to let the host decide.`,
          }),
      ),
    )
  })

/** Reads execution policy through the shared configuration logic. */
export const loadConfig = (env: Host["env"], root: string) =>
  Effect.gen(function* () {
    const host = yield* agentHostOf(env)
    return yield* executionConfig({ cwd: root, env, host, authorize: () => true }, root).pipe(
      Effect.mapError(
        (error) =>
          new Usage({ message: error.message, hint: "Check HolyAgent execution settings." }),
      ),
    )
  })
