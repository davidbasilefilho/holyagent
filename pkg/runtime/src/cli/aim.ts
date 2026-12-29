import { inMinutes } from "@holyagent/core/domain/aim.ts"
import { endAim, type SessionAim, startAim } from "@holyagent/core/state/aims.ts"
import { sessionOf } from "@holyagent/core/state/reminders.ts"
import { Effect } from "effect"

import { stringFlag } from "./args.ts"
import { Usage } from "./errors.ts"
import type { Command } from "./types.ts"

/** How many of the last aims a new one is answered with. */
const SHOWN = 5

const START = "aim start <what will be delivered> --minutes <n>"

const minutesBetween = (start: string, end: string) =>
  inMinutes(Date.parse(end) - Date.parse(start))

const endedRow = ({ text, minutes, startedAt, endedAt = startedAt }: SessionAim) => ({
  text,
  saidMinutes: minutes,
  tookMinutes: minutesBetween(startedAt, endedAt),
})

/** The `aim` commands: how long a session says its own work will take, and how long it took. */
export const AIM_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["aim", "start"],
    usage: START,
    summary: "Say what you will deliver and in how many minutes, and see how your last aims went",
    notes: [
      "the program keeps the time, so write none. `last` has the last aims of this machine, of every session and project, with the minutes said and taken, the newest first: use it to correct the number you say next",
      "`open` has the aims this session began before and did not end. End those that are done",
      "it is written in the user's own .holyagent folder and never leaves it. The last 20 that ended are kept. One that nobody ended counts for nothing and is removed after a day",
    ],
    flags: { minutes: "string" },
    positionals: 1,
    stateless: true,
    run: (call) =>
      Effect.gen(function* () {
        const text = call.args.positionals[0]?.trim() ?? ""
        const minutes = stringFlag(call.args, "minutes") ?? ""
        if (text === "" || !/^[1-9]\d{0,5}$/.test(minutes))
          return yield* new Usage({
            message:
              "aim start needs what will be delivered and --minutes, a positive whole number",
            hint: `Usage: holyagent-cli ${START}`,
          })
        const session = sessionOf(call.env)
        const { started, ended, open } = yield* startAim(call.env, {
          text,
          minutes: Number(minutes),
          ...(session === undefined ? {} : { session }),
        })
        return {
          id: started.id,
          ...(ended.length === 0 ? {} : { last: ended.slice(0, SHOWN).map(endedRow) }),
          ...(open.length === 0
            ? {}
            : {
                open: open.map((aim) => ({
                  id: aim.id,
                  text: aim.text,
                  saidMinutes: aim.minutes,
                  soFarMinutes: minutesBetween(aim.startedAt, started.startedAt),
                })),
              }),
        }
      }),
  },
  {
    path: ["aim", "end"],
    usage: "aim end [<id>]",
    summary: "End the aim this session began last, or the one with the id, and see said and taken",
    notes: [
      "end it when what it names is delivered, or when that is given up. An aim that ended keeps its time",
    ],
    flags: {},
    positionals: 1,
    optional: true,
    stateless: true,
    run: (call) =>
      Effect.gen(function* () {
        const id = call.args.positionals[0]
        const aim = yield* endAim(call.env, { id, session: sessionOf(call.env) })
        if (aim === undefined)
          return yield* new Usage({
            message:
              id === undefined
                ? "this session has no aim that goes on"
                : `no aim that goes on has the id ${id}`,
            hint: `\`holyagent-cli ${START}\` begins one and prints its id.`,
          })
        return { id: aim.id, ...endedRow(aim) }
      }),
  },
]
