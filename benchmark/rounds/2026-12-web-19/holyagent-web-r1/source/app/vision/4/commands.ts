import {
  CATEGORIES,
  type Category,
  CATEGORY_NAMES,
  clashAt,
  clock,
  DAY_END,
  DAY_START,
  MAX_MINUTES,
  STEP,
  type Task,
} from "../../tide/model"
import type { Planner } from "../../tide/use-planner"

/** The commands with a phrase that shows how each is typed. */
export const COMMANDS = [
  { verb: "add", example: "add Call Marta 30m at 16:45 #home", does: "Add a task" },
  { verb: "start", example: "start ", does: "Punch in on a task" },
  { verb: "pause", example: "pause", does: "Hold the timer" },
  { verb: "stop", example: "stop", does: "End the session" },
  { verb: "done", example: "done ", does: "Mark a task done" },
  { verb: "move", example: "move ", does: "Give it a time" },
  { verb: "queue", example: "queue ", does: "Send a task back" },
  { verb: "remove", example: "remove ", does: "Remove a task" },
  { verb: "week", example: "week", does: "Show last week" },
  { verb: "day", example: "day", does: "Show today" },
] as const

const TAKES_TASK = ["start", "done", "move", "queue", "remove"]

const findTask = (tasks: ReadonlyArray<Task>, words: string) => {
  const wanted = words.trim().toLowerCase()
  if (wanted === "") return undefined
  return (
    tasks.find((task) => task.title.toLowerCase() === wanted) ??
    tasks.find((task) => task.title.toLowerCase().startsWith(wanted)) ??
    tasks.find((task) => task.title.toLowerCase().includes(wanted))
  )
}

const categoryOf = (word: string): Category | undefined =>
  CATEGORIES.find(
    (name) => name === word || CATEGORY_NAMES[name].toLowerCase().split(" ")[0] === word,
  )

const TIME = /(?:^|\s)(?:at\s+|@)?(\d{1,2}):(\d{2})(?=\s|$)/i
const LENGTH = /(?:^|\s)(\d{1,3})\s*(m|min|h)(?=\s|$)/i
const KIND = /(?:^|\s)#([a-z]+)/i

const timeIn = (words: string) => {
  const match = TIME.exec(words)
  if (match === null) return undefined
  return Math.round((Number(match[1]) * 60 + Number(match[2])) / STEP) * STEP
}

const outside = (start: number, minutes: number) => start < DAY_START || start + minutes > DAY_END

/** What the line can be completed to, for the list under it. */
export const suggest = (line: string, tasks: ReadonlyArray<Task>): ReadonlyArray<string> => {
  const [verb = "", ...rest] = line.trimStart().toLowerCase().split(" ")
  if (rest.length === 0)
    return COMMANDS.filter((command) => command.verb.startsWith(verb)).map(
      (command) => command.example,
    )
  if (!TAKES_TASK.includes(verb) || TIME.test(line)) return []
  const words = rest.join(" ").trim()
  return tasks
    .filter((task) => task.title.toLowerCase().includes(words))
    .filter((task) => (verb === "queue" ? task.start !== null : verb !== "start" || !task.done))
    .map((task) => `${verb} ${task.title}${verb === "move" ? " 16:45" : ""}`)
    .slice(0, 8)
}

/** Runs a typed line. The planner says what came of it; an error is said here. */
export const run = (line: string, planner: Planner, show: (view: "day" | "week") => void) => {
  const [first = "", ...rest] = line.trim().split(/\s+/)
  const verb = first.toLowerCase()
  const words = rest.join(" ")
  const { say } = planner

  if (verb === "week" || verb === "day") {
    show(verb)
    return true
  }
  if (verb === "pause" || verb === "stop") {
    if (planner.session === null || (verb === "pause" && !planner.running)) {
      say("Nothing is running. Type start and a task")
      return false
    }
    if (verb === "pause") planner.pause()
    else planner.stop()
    return true
  }
  if (verb === "add") {
    const kind = KIND.exec(words)?.[1]?.toLowerCase()
    const category = kind === undefined ? "admin" : categoryOf(kind)
    if (category === undefined) {
      say(`#${kind} is no category. Use #deep, #admin, #health, #home or #learning`)
      return false
    }
    const length = LENGTH.exec(words)
    const typed = length === null ? 30 : Number(length[1]) * (length[2] === "h" ? 60 : 1)
    const minutes = Math.min(MAX_MINUTES, Math.max(STEP, Math.ceil(typed / STEP) * STEP))
    const start = timeIn(words) ?? null
    const title = words.replace(TIME, " ").replace(LENGTH, " ").replace(KIND, " ").trim()
    if (title === "") {
      say("Name the task: add Call Marta 30m")
      return false
    }
    if (start !== null && outside(start, minutes)) {
      say(`The card runs from ${clock(DAY_START)} to 24:00`)
      return false
    }
    const clash = start === null ? undefined : clashAt(planner.tasks, null, start, minutes)
    if (clash !== undefined) {
      say(`Those slots are taken by ${clash.title}`)
      return false
    }
    planner.add({ title: title.replace(/\s+/g, " "), category, minutes, start })
    return true
  }
  if (!TAKES_TASK.includes(verb)) {
    say(`${first === "" ? "An empty line" : `"${first}"`} is no command. Try add, start or stop`)
    return false
  }
  const at = verb === "move" ? timeIn(words) : undefined
  const task =
    verb === "start" && words === ""
      ? planner.selected
      : findTask(planner.tasks, verb === "move" ? words.replace(TIME, " ") : words)
  if (task === undefined) {
    say(words === "" ? `Name the task to ${verb}` : `No task matches "${words}"`)
    return false
  }
  if (verb === "start") planner.start(task.id)
  if (verb === "done") planner.toggleDone(task.id)
  if (verb === "remove") planner.remove(task.id)
  if (verb === "queue") {
    if (task.start === null) {
      say(`${task.title} is in the queue already`)
      return false
    }
    planner.unschedule(task.id)
  }
  if (verb === "move") {
    if (at === undefined || outside(at, task.minutes)) {
      say(`Give a time on the card: move ${task.title} 16:45`)
      return false
    }
    return planner.schedule(task.id, at)
  }
  return true
}
