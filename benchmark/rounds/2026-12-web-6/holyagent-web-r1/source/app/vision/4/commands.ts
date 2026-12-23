/** The command line: turns a short typed phrase into a change of the day. */
import { CATEGORY_NAMES } from "@/lib/tide/example"
import {
  CATEGORY_IDS,
  type CategoryId,
  clamp,
  clock,
  collision,
  length,
  MAX_DURATION,
  overlapReason,
  QUARTER,
  snap,
  type Task,
} from "@/lib/tide/plan"
import type { PlannerAction, PlannerState } from "@/lib/tide/planner"

export type Command =
  | { readonly kind: "action"; readonly echo: string; readonly action: PlannerAction }
  | { readonly kind: "view"; readonly echo: string; readonly week: boolean }
  | { readonly kind: "error"; readonly echo: string }

/** The commands the card lists, each with the phrase that a press puts on the line. */
export const COMMANDS = [
  { phrase: "add ", usage: "add name 30m 15:00", does: "New task, #errands sets its category" },
  { phrase: "put ", usage: "put name 11:30", does: "Punch it into the card" },
  { phrase: "start ", usage: "start name", does: "Run the timer on it" },
  { phrase: "pause", usage: "pause, resume, stop", does: "Hold or end the timer" },
  { phrase: "done ", usage: "done name", does: "Finish it" },
  { phrase: "queue ", usage: "queue name", does: "Back to the queue" },
  { phrase: "remove ", usage: "remove name, undo", does: "Take it out, or put it back" },
  { phrase: "week", usage: "week, day", does: "Switch the view" },
] as const

const error = (echo: string): Command => ({ kind: "error", echo })
const act = (echo: string, action: PlannerAction): Command => ({ kind: "action", echo, action })

/** "15:00" or "9" as minutes after midnight. */
const timeOf = (word: string) => {
  const match = /^(\d{1,2})(?::([0-5]\d))?$/.exec(word)
  if (match === null) return undefined
  const minutes = Number(match[1]) * 60 + Number(match[2] ?? 0)
  return minutes <= 24 * 60 ? minutes : undefined
}

/** "30m", "2h" or "1h30" as a whole number of quarters. */
const durationOf = (word: string) => {
  const match = /^(?:(\d{1,2})h)?(?:(\d{1,3})m?)?$/i.exec(word)
  if (match === null || !/[hm]/i.test(word)) return undefined
  const minutes = Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0)
  return clamp(Math.round(minutes / QUARTER) * QUARTER, QUARTER, MAX_DURATION)
}

const categoryOf = (word: string): CategoryId | undefined =>
  word.length > 1 && word.startsWith("#")
    ? CATEGORY_IDS.find((id) => id.startsWith(word.slice(1).toLowerCase()))
    : undefined

/** The one task a name stands for: a start of its title counts for more than a middle. */
const find = (tasks: ReadonlyArray<Task>, name: string): Task | string => {
  const wanted = name.trim().toLowerCase()
  if (wanted === "") return "Which task? Type a part of its name"
  const starts = tasks.filter(({ title }) => title.toLowerCase().startsWith(wanted))
  const matches =
    starts.length > 0 ? starts : tasks.filter(({ title }) => title.toLowerCase().includes(wanted))
  const [first, second] = matches
  if (first === undefined) return `No task has “${name.trim()}” in its name`
  if (second !== undefined) return `Matches ${first.title} and ${second.title}`
  return first
}

const add = (state: PlannerState, words: ReadonlyArray<string>): Command => {
  const name: Array<string> = []
  let duration = 30
  let start: number | null = null
  let category: CategoryId = "studio"
  for (const word of words) {
    const wantedCategory = categoryOf(word)
    const wantedDuration = durationOf(word)
    const wantedStart = word.includes(":") ? timeOf(word) : undefined
    if (wantedCategory !== undefined) category = wantedCategory
    else if (wantedDuration !== undefined) duration = wantedDuration
    else if (wantedStart !== undefined) start = wantedStart
    else name.push(word)
  }
  const title = name.join(" ")
  if (title === "") return error("Add what? Type a name, then 30m and 15:00")
  const at = start === null ? null : snap(start, duration)
  const blocker = at === null ? undefined : collision(state.tasks, "", at, duration)
  if (blocker !== undefined) return error(overlapReason(blocker))
  const shown = `${title[0]?.toUpperCase() ?? ""}${title.slice(1)}`
  return act(
    `Add “${shown}”, ${length(duration)}, ${CATEGORY_NAMES[category]}, ${at === null ? "queue" : clock(at)}`,
    { type: "add", draft: { title: shown, duration, start: at, category } },
  )
}

const put = (state: PlannerState, words: ReadonlyArray<string>): Command => {
  const start = timeOf(words.at(-1) ?? "")
  const task = find(state.tasks, (start === undefined ? words : words.slice(0, -1)).join(" "))
  if (typeof task === "string") return error(task)
  if (start === undefined) return error(`Put ${task.title} when? Add a time, as in 11:30`)
  const at = snap(start, task.duration)
  const blocker = collision(state.tasks, task.id, at, task.duration)
  return blocker === undefined
    ? act(`Put ${task.title} at ${clock(at)}`, { type: "schedule", id: task.id, start: at })
    : error(overlapReason(blocker))
}

/** Reads a phrase, or gives undefined while the line is empty. */
export const read = (state: PlannerState, phrase: string): Command | undefined => {
  const [verb = "", ...words] = phrase.trim().split(/\s+/)
  const name = words.join(" ")
  const withTask = (make: (task: Task) => Command) => {
    const task = find(state.tasks, name)
    return typeof task === "string" ? error(task) : make(task)
  }
  switch (verb.toLowerCase()) {
    case "":
      return undefined
    case "add":
      return add(state, words)
    case "put":
    case "move":
      return put(state, words)
    case "start":
      return withTask((task) => act(`Start ${task.title}`, { type: "start", id: task.id }))
    case "pause":
      return state.timer?.running === true
        ? act("Pause the timer", { type: "pause" })
        : error("The timer is not running")
    case "resume":
      return state.timer?.running === false
        ? act("Resume the timer", { type: "resume" })
        : error("The timer is not paused")
    case "stop":
      return state.timer === null
        ? error("The timer is not running")
        : act("Stop the timer", { type: "stop" })
    case "done":
      return withTask((task) =>
        act(`Finish ${task.title}`, { type: "complete", id: task.id, done: true }),
      )
    case "queue":
      return withTask((task) =>
        task.start === null
          ? error(`${task.title} is in the queue already`)
          : act(`Queue ${task.title}`, { type: "unschedule", id: task.id }),
      )
    case "remove":
      return withTask((task) => act(`Remove ${task.title}`, { type: "remove", id: task.id }))
    case "undo":
      return state.removed === null
        ? error("Nothing to put back")
        : act(`Put back ${state.removed.title}`, { type: "restore", task: state.removed })
    case "week":
      return { kind: "view", echo: "Show the week", week: true }
    case "day":
      return { kind: "view", echo: "Show the day", week: false }
    default:
      return error(`No command “${verb}”. Try add, put, start or done`)
  }
}
