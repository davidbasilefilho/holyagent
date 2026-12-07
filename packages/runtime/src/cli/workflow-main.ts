#!/usr/bin/env bun
import { Effect, Schema } from "effect"

import { recordRun } from "../telemetry/record.ts"
import { describeFailure } from "./errors.ts"
import { Payload } from "./hook-payload.ts"
import { nonBlank, stdin } from "./stdin.ts"
import { workflowReply } from "./workflow-hook.ts"

// The entry of the `PreToolUse` hook for the Workflow tool. It answers exactly as
// `holyagent hook workflow` does (the same payload, the same reply, the same failure line and exit
// code 1, which the plugin's `onFailure: block` turns into a block), but loads only what the check
// needs, not the whole CLI, which is most of what a start of the bundle costs.
const reply = await Effect.runPromise(
  stdin.pipe(
    nonBlank,
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(Payload))),
    Effect.flatMap(workflowReply),
    Effect.map((stdout) => ({ stdout, stderr: "", code: 0 })),
    Effect.catch((error) =>
      Effect.succeed({
        stdout: "",
        stderr: `holyagent hook workflow: ${describeFailure(error).message}\n`,
        code: 1,
      }),
    ),
  ),
)
process.stdout.write(reply.stdout)
process.stderr.write(reply.stderr)
process.exitCode = reply.code
Effect.runSync(
  recordRun({
    command: "hook workflow",
    durationMs: performance.now(),
    exitCode: reply.code,
    harness: "claude",
    env: process.env,
  }),
)
