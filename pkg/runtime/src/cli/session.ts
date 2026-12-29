import { isSessionId, pauseSession } from "@holyagent/core/state/delivery.ts"
import { sessionOf } from "@holyagent/core/state/reminders.ts"
import { Effect } from "effect"

import { Usage } from "./errors.ts"
import type { Command } from "./types.ts"

/** The `session` commands: what an agent says about the session it runs in. */
export const SESSION_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["session", "pause"],
    usage: "session pause",
    summary: "Keep this session stopped until its next message, with no reminder that wakes it",
    notes: [
      "for a session the person told to stop or to wait, and for one that waits for them to say what they meant. The next message ends the pause by itself. A watch or a background task still wakes the session, so end those first",
    ],
    flags: {},
    positionals: 0,
    stateless: true,
    run: (call) =>
      Effect.gen(function* () {
        const session = sessionOf(call.env)
        if (!isSessionId(session))
          return yield* new Usage({
            message: "this host does not say which session runs the command",
            hint: "Nothing wakes a session here after its last message, so stop without a pause.",
          })
        yield* pauseSession(session)
        return { paused: session, until: "the next message" }
      }),
  },
]
