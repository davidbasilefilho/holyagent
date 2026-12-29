/**
 * `job.ts <request> <word>…`: runs a command under the lease in JavaScript, on a machine with the
 * number of slots in `TRIAL_SLOTS`, for `both.test.ts`. `trial` does the same in Blood.
 */
import { tmpdir } from "node:os"

import { Effect } from "effect"

import { conversationOf } from "../../core/src/lease/conversation.ts"
import { leaseDirectory, withLease } from "../../core/src/lease/lease.ts"
import { spawnProcess } from "../../core/src/platform/process.ts"

const GIB = 1024 ** 3
const [request = "{}", ...command] = process.argv.slice(2)
const { first = false, ...asked } = JSON.parse(request) as { readonly first?: boolean }
const folder = process.cwd()

process.exitCode = await Effect.runPromise(
  Effect.gen(function* () {
    const from = yield* conversationOf(folder, process.env.CLAUDE_CODE_SESSION_ID)
    return yield* withLease(
      leaseDirectory(process.env, tmpdir()),
      () => Effect.promise(() => spawnProcess({ cmd: command, stdout: "inherit" }).exited),
      {
        first,
        job: { ...asked, command: command.join(" "), folder, from },
        slots: () => Number(process.env.TRIAL_SLOTS),
        memory: { total: 64 * GIB, free: 56 * GIB },
        diskWait: () => undefined,
        onWait: (why) => Effect.sync(() => void process.stderr.write(`holyagent: ${why}\n`)),
      },
    )
  }),
)
