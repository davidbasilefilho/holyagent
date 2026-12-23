import { CATEGORIES, type Category, type Task } from "../../tide/data"
import { nearestFree, type Tide } from "../../tide/store"
import { LONGEST } from "../../tide/task-dialog"
import { clamp, clock, DAY_END, length, snap, STEP } from "../../tide/time"

/** What the command line answers: one line, and whether the command was understood. */
export interface Reply {
  readonly ok: boolean
  readonly text: string
}

/** The commands as the list beside the card shows them, each one ready to run. */
export const EXAMPLES = [
  { phrase: "add Water the plants 30m @17:30", does: "new task, punched in" },
  { phrase: "start cello", does: "run the timer" },
  { phrase: "pause", does: "hold it" },
  { phrase: "stop", does: "end it" },
  { phrase: "done dinner", does: "tick it off" },
  { phrase: "move dinner 19:00", does: "new time" },
  { phrase: "week", does: "last week’s cards" },
] as const

const NEEDS_TASK = ["start", "done", "move", "queue", "remove"] as const

const ok = (text: string): Reply => ({ ok: true, text })
const no = (text: string): Reply => ({ ok: false, text })

const TIME = /(?:^|\s)(?:@|at\s+)?(\d{1,2}):(\d{2})(?=\s|$)/i
const LENGTH = /(?:^|\s)(?:(\d+)\s?h(?:\s?(\d{1,2})\s?m?)?|(\d+)\s?m(?:in)?)(?=\s|$)/i
const KIND = /(?:^|\s)#(\w+)(?=\s|$)/

/** Takes a pattern out of a phrase: what matched, and the phrase without it. */
const take = (phrase: string, pattern: RegExp) => {
  const match = pattern.exec(phrase)
  return { match, rest: match ? phrase.replace(match[0], " ") : phrase }
}

const minutesOf = (match: RegExpExecArray | null) => {
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  return hours <= 24 && minutes < 60 ? hours * 60 + minutes : null
}

/** The task whose name holds the words, one that starts with them first. */
const named = (tasks: ReadonlyArray<Task>, words: string) => {
  const wanted = words.trim().toLowerCase()
  if (wanted === "") return undefined
  const fits = tasks.filter((task) => task.title.toLowerCase().includes(wanted))
  return fits.find((task) => task.title.toLowerCase().startsWith(wanted)) ?? fits[0]
}

const add = (tide: Tide, phrase: string): Reply => {
  const time = take(phrase, TIME)
  const size = take(time.rest, LENGTH)
  const kind = take(size.rest, KIND)
  const title = kind.rest.replace(/\s+/g, " ").trim()
  if (title === "") return no("Name the task: add Water the plants 30m")
  const wanted = CATEGORIES.find((entry) => entry === kind.match?.[1]?.toLowerCase())
  if (kind.match && !wanted) return no(`Categories: ${CATEGORIES.map((c) => `#${c}`).join(" ")}`)
  const category: Category = wanted ?? "work"
  const asked = size.match
    ? size.match[3] === undefined
      ? Number(size.match[1]) * 60 + Number(size.match[2] ?? 0)
      : Number(size.match[3])
    : 30
  const minutes = clamp(snap(asked), STEP, LONGEST)
  const draft = { title, category, minutes }
  const at = minutesOf(time.match)
  if (at === null) {
    tide.add(draft, null, true)
    return ok(`Queued ${title}, ${length(minutes)}`)
  }
  const start = nearestFree(tide.tasks, "", at, minutes, tide.dayStart)
  tide.select(tide.add(draft, start, true))
  if (start === null) return ok(`No room today, so ${title} is queued`)
  return ok(
    start === at
      ? `Punched ${title} in at ${clock(start)}`
      : `${clock(at)} is taken, so ${title} is in at ${clock(start)}`,
  )
}

/** Runs a typed phrase on the day and says what came of it. */
export const run = (tide: Tide, phrase: string, show: (view: "day" | "week") => void): Reply => {
  const [verb = "", ...words] = phrase.trim().split(/\s+/)
  const rest = words.join(" ")
  switch (verb.toLowerCase()) {
    case "":
      return no("Type a command, such as add, start or stop")
    case "add":
      return add(tide, rest)
    case "start": {
      const task = rest === "" ? tide.focus : named(tide.tasks, rest)
      if (!task) return no(rest === "" ? "Nothing to start" : `No task called ${rest}`)
      return tide.start(task.id)
        ? ok(`Running ${task.title}`)
        : no(`${task.title} has no time left`)
    }
    case "pause":
      if (tide.phase !== "running") return no("Nothing is running")
      tide.pause()
      return ok("Paused")
    case "resume":
      if (tide.phase !== "paused") return no("Nothing is paused")
      tide.resume()
      return ok("Running again")
    case "stop":
      if (!tide.active) return no("Nothing is running")
      tide.stop()
      return ok(`Stopped ${tide.active.title}`)
    case "week":
      show("week")
      return ok("Last week’s cards")
    case "day":
      show("day")
      return ok("Today’s card")
    case "done":
    case "queue":
    case "remove":
    case "move": {
      const time = verb === "move" ? take(rest, TIME) : { match: null, rest }
      const task = named(tide.tasks, time.rest)
      if (!task)
        return no(rest === "" ? `Say which task: ${verb} dinner` : `No task called ${rest}`)
      tide.select(task.id)
      if (verb === "done") {
        tide.toggleDone(task.id)
        return ok(`${task.title} is ${task.done ? "open again" : "done"}`)
      }
      if (verb === "queue") {
        tide.unschedule(task.id)
        return ok(`${task.title} is back in the queue`)
      }
      if (verb === "remove") {
        tide.remove(task.id)
        return ok(`Removed ${task.title}`)
      }
      const at = minutesOf(time.match)
      if (at === null || at >= DAY_END) return no(`Say when: move ${task.title} 17:00`)
      const start = nearestFree(tide.tasks, task.id, at, task.minutes, tide.dayStart)
      if (start === null) return no(`No room for ${task.title}`)
      tide.schedule(task.id, start)
      return ok(`${task.title} is in at ${clock(start)}`)
    }
    default:
      return no(`Unknown command: ${verb}`)
  }
}

/** What the command line offers to complete a phrase with. */
export const complete = (tide: Tide, phrase: string): ReadonlyArray<string> => {
  const typed = phrase.trimStart().toLowerCase()
  if (typed === "") return EXAMPLES.map(({ phrase: example }) => example)
  const [verb = "", ...rest] = typed.split(/\s+/)
  const words = rest.join(" ")
  if (typed.includes(" ") && NEEDS_TASK.some((entry) => entry === verb))
    return tide.tasks
      .filter(
        (task) => task.title.toLowerCase().includes(words) && !(verb === "start" && task.done),
      )
      .slice(0, 6)
      .map((task) => `${verb} ${task.title}${verb === "move" ? " " : ""}`)
      .filter((entry) => entry.toLowerCase() !== typed)
  return [
    ...EXAMPLES.map(({ phrase: example }) => example),
    "resume",
    "queue dinner",
    "remove dinner",
    "day",
  ].filter((entry) => entry.toLowerCase().startsWith(typed) && entry.toLowerCase() !== typed)
}
