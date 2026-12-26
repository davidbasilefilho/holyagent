import type { Task } from "../../tide/data"
import { parsePhrase, parseTime } from "../../tide/phrase"
import { conflictAt, type Planner, remaining, snap } from "../../tide/planner"
import { clock, countdown, length } from "../../tide/time"

/** What the person sees beside the card, which a command may change too. */
export type View = "card" | "queue" | "timer" | "week"

/** The commands with an example of each, as the panel lists them. */
export const EXAMPLES = [
  "add Read 45m at 14:00",
  "start 8",
  "pause",
  "stop",
  "done 4",
  "move 5 16:30",
  "queue 6",
  "remove 9",
  "week",
] as const

const ON_TASKS = ["start", "done", "move", "queue", "remove"]
const ALONE = [
  "add ",
  ...ON_TASKS.map((verb) => `${verb} `),
  "pause",
  "resume",
  "stop",
  "day",
  "week",
]

/** The phrases that would complete what has been typed: a command first, then the task it is for. */
export const suggest = (typed: string, tasks: ReadonlyArray<Task>): ReadonlyArray<string> => {
  const text = typed.trimStart().toLowerCase()
  const [verb = "", rest] = text.split(/\s+(.*)/)
  if (rest === undefined) return ALONE.filter((command) => command.startsWith(text))
  if (!ON_TASKS.includes(verb)) return []
  return tasks
    .filter(
      (task) =>
        (verb === "queue" ? task.start !== null : true) &&
        `${task.number} ${task.title}`.toLowerCase().includes(rest) &&
        `${task.number}` !== rest,
    )
    .slice(0, 8)
    .map((task) => `${verb} ${task.number} ${task.title}`)
}

/** The task a phrase names by its number or by part of its title. */
const taskOf = (phrase: string, tasks: ReadonlyArray<Task>) => {
  const number = /^#?(\d+)\b/.exec(phrase)?.[1]
  const name = phrase.trim().toLowerCase()
  return number === undefined
    ? tasks.find((task) => name !== "" && task.title.toLowerCase().includes(name))
    : tasks.find((task) => task.number === Number(number))
}

const label = (task: Task) => `#${task.number} ${task.title}`

const add = (phrase: string, planner: Planner) => {
  const draft = parsePhrase(` ${phrase}`)
  if (draft.title === "") return "Name the task: add Read 45m at 14:00"
  const start = draft.start === null ? null : snap(draft.start, draft.duration)
  const blocker = start === null ? undefined : conflictAt(planner.tasks, "", start, draft.duration)
  const task = planner.add({ ...draft, start: blocker === undefined ? start : null })
  planner.select(task.id)
  if (blocker !== undefined) return `${label(blocker)} is there. ${label(task)} waits in the queue`
  return start === null
    ? `Queued ${label(task)}, ${length(task.duration)}`
    : `Punched ${label(task)} at ${clock(start)}`
}

const move = (phrase: string, task: Task, planner: Planner) => {
  const time = /\s(?:at\s|@)?(\d{1,2})(?::(\d{2}))?$/i.exec(phrase)
  if (time === null) return `Say when: move ${task.number} 16:30`
  const start = snap(parseTime(time[1], time[2]), task.duration)
  const blocker = conflictAt(planner.tasks, task.id, start, task.duration)
  if (blocker !== undefined) return `${label(blocker)} is already there`
  planner.schedule(task.id, start)
  return `Moved ${label(task)} to ${clock(start)}`
}

/** Carries out a typed phrase and gives the line that answers it. */
export const run = (typed: string, planner: Planner, show: (view: View) => void): string => {
  const phrase = typed.trim().replace(/^\/\s*/, "")
  const [verb = "", rest = ""] = phrase.split(/\s+(.*)/)
  const { active } = planner
  const task = taskOf(rest, planner.tasks)
  const command = verb.toLowerCase()
  if (ON_TASKS.includes(command) && task === undefined)
    return rest === "" ? `Which task? ${command} 8` : `No task matches “${rest}”`
  switch (command) {
    case "add":
      return add(rest, planner)
    case "day":
    case "card":
      show("card")
      return "Today’s card"
    case "week":
      show("week")
      return "Last week’s cards"
    case "pause":
    case "stop":
      if (active === undefined) return "No timer is running"
      if (command === "pause") planner.pause()
      else planner.stop()
      return `${command === "pause" ? "Paused" : "Stopped"} ${label(active)}, ${countdown(remaining(active))} left`
    case "resume":
      if (active === undefined) return "No timer to resume"
      planner.resume()
      return `Resumed ${label(active)}`
  }
  if (task === undefined) return `No command “${verb}”. Try add, start, stop, done or move`
  switch (command) {
    case "start":
      return planner.start(task.id) ? `Started ${label(task)}` : `Could not start ${label(task)}`
    case "done":
      planner.toggleDone(task.id)
      return `${task.done ? "Reopened" : "Done"}: ${label(task)}`
    case "move":
      return move(rest, task, planner)
    case "queue":
      planner.unschedule(task.id)
      return `Back in the queue: ${label(task)}`
    case "remove":
      planner.remove(task.id)
      return `Removed ${label(task)}`
    default:
      return `No command “${verb}”. Try add, start, stop, done or move`
  }
}
