import {
  CATEGORIES,
  type CategoryId,
  clashWith,
  clock,
  DAY_END,
  DAY_START,
  freeStarts,
  MAX_MINUTES,
  SLOT,
  type Task,
} from "../../tide/model"
import type { Tide } from "../../tide/store"

export type View = "day" | "week"

interface Command {
  readonly verb: string
  /** What the command does, for the list of commands. */
  readonly does: string
  /** A phrase that works on the example day. */
  readonly example: string
  /** Whether a task's name follows the verb. */
  readonly takesTask: boolean
}

export const COMMANDS: ReadonlyArray<Command> = [
  {
    verb: "add",
    does: "New task",
    example: "add Water plants 15m at 18:00 #home",
    takesTask: false,
  },
  { verb: "put", does: "Schedule", example: "put Read chapter six at 15:15", takesTask: true },
  { verb: "start", does: "Start focus", example: "start Draft the spring report", takesTask: true },
  { verb: "pause", does: "Pause focus", example: "pause", takesTask: false },
  { verb: "stop", does: "Stop focus", example: "stop", takesTask: false },
  { verb: "done", does: "Complete", example: "done Draft the spring report", takesTask: true },
  { verb: "back", does: "To the queue", example: "back Spanish lesson", takesTask: true },
  { verb: "edit", does: "Change", example: "edit Walk with Sam", takesTask: true },
  { verb: "remove", does: "Remove", example: "remove Fix the dripping tap", takesTask: true },
  { verb: "week", does: "Show the week", example: "week", takesTask: false },
  { verb: "day", does: "Show the day", example: "day", takesTask: false },
]

const TIME = /(?:^|\s)(?:at|@)\s*(\d{1,2})(?::(\d{2}))?(?=\s|$)/i
const LENGTH = /(?:^|\s)(?:(\d+)\s*h(?:ours?)?)?\s*(?:(\d+)\s*m(?:in(?:utes?)?)?)?(?=\s|$)/i
const KIND = /(?:^|\s)#(\w+)/

/** Takes `at 14:00` out of a phrase. The minutes go to the nearest quarter hour. */
const takeTime = (phrase: string) => {
  const found = TIME.exec(phrase)
  if (found === null) return { phrase, start: null }
  const minutes = Number(found[1]) * 60 + Number(found[2] ?? 0)
  return {
    phrase: phrase.replace(TIME, " ").trim(),
    start: Math.round(minutes / SLOT) * SLOT,
  }
}

/** Takes a length such as `45m`, `1h` or `1h30m` out of a phrase; 30 minutes without one. */
const takeLength = (phrase: string) => {
  for (const found of phrase.matchAll(new RegExp(LENGTH, "gi"))) {
    const minutes = Number(found[1] ?? 0) * 60 + Number(found[2] ?? 0)
    if (minutes === 0) continue
    return {
      phrase: phrase.replace(found[0], " ").trim(),
      minutes: Math.min(MAX_MINUTES, Math.max(SLOT, Math.round(minutes / SLOT) * SLOT)),
    }
  }
  return { phrase, minutes: 30 }
}

const takeCategory = (phrase: string): { phrase: string; category: CategoryId } => {
  const word = KIND.exec(phrase)?.[1]?.toLowerCase()
  const category = CATEGORIES.find((other) => word !== undefined && other.id.startsWith(word))
  return {
    phrase: phrase.replace(KIND, " ").trim(),
    category: category?.id ?? "work",
  }
}

const findTask = (tasks: ReadonlyArray<Task>, name: string) => {
  const wanted = name.trim().toLowerCase()
  if (wanted === "") return undefined
  const open = [...tasks.filter((task) => !task.done), ...tasks.filter((task) => task.done)]
  return (
    open.find((task) => task.title.toLowerCase().startsWith(wanted)) ??
    open.find((task) => task.title.toLowerCase().includes(wanted))
  )
}

const split = (text: string) => {
  const trimmed = text.trim().replace(/\s+/g, " ")
  const [verb = "", ...rest] = trimmed.split(" ")
  return { verb: verb.toLowerCase(), rest: rest.join(" ") }
}

/** Runs a typed phrase. Gives a message when it could not, and undefined when it did. */
export const run = (text: string, tide: Tide, show: (view: View) => void): string | undefined => {
  const { verb, rest } = split(text)
  const { tasks, timer, selected } = tide.get()

  if (verb === "add") {
    const timed = takeTime(rest)
    const kind = takeCategory(timed.phrase)
    const { phrase: title, minutes } = takeLength(kind.phrase)
    if (title === "") return "Give the task a name: add Call mum 15m"
    const { start } = timed
    if (start !== null && (start < DAY_START || start + minutes > DAY_END))
      return `The card runs from ${clock(DAY_START)} to ${clock(DAY_END)}`
    const clash = start === null ? undefined : clashWith(tasks, null, start, minutes)
    if (start !== null && clash !== undefined)
      return `No room at ${clock(start)}: it overlaps ${clash.title}`
    tide.add({ title, category: kind.category, minutes, start })
    return undefined
  }
  if (verb === "pause" || verb === "stop") {
    if (timer === null) return "No focus is running"
    if (verb === "pause") tide.pause()
    else tide.stop()
    return undefined
  }
  if (verb === "week" || verb === "day") {
    show(verb)
    return undefined
  }

  const command = COMMANDS.find((other) => other.verb === verb)
  if (command === undefined)
    return verb === "" ? "Type a command, such as start" : `No command named ${verb}`
  const { phrase, start } = verb === "put" ? takeTime(rest) : { phrase: rest, start: null }
  const task =
    phrase === "" && verb === "start"
      ? tasks.find((other) => other.id === (timer?.taskId ?? selected))
      : findTask(tasks, phrase)
  if (task === undefined)
    return phrase === "" ? `Name a task: ${command.example}` : `No task matches ${phrase}`

  switch (verb) {
    case "start":
      tide.start(task.id)
      break
    case "done":
      if (!task.done) tide.complete(task.id, true)
      break
    case "put":
      if (start === null) return `Add a time: put ${task.title} at 15:00`
      tide.place(task.id, start)
      break
    case "back":
      if (task.start === null) return `${task.title} is in the queue already`
      tide.unschedule(task.id)
      break
    case "edit":
      tide.openEditor(task.id)
      break
    default:
      tide.remove(task.id)
  }
  return undefined
}

const MOST = 6

/** Whole phrases that begin with what was typed so far. */
export const suggest = (
  text: string,
  tasks: ReadonlyArray<Task>,
  now: number,
): ReadonlyArray<string> => {
  if (text.trim() === "") return []
  const { verb, rest } = split(text)
  if (!text.trimStart().includes(" "))
    return COMMANDS.filter((command) => command.verb.startsWith(verb) && command.verb !== verb).map(
      (command) => (command.takesTask ? `${command.verb} ` : command.verb),
    )
  const command = COMMANDS.find((other) => other.verb === verb)
  if (command === undefined || !command.takesTask) return []
  const name = takeTime(rest).phrase.toLowerCase()
  return tasks
    .filter((task) => task.title.toLowerCase().includes(name))
    .filter((task) => (verb === "back" ? task.start !== null : !task.done || verb === "remove"))
    .flatMap((task) => {
      if (verb !== "put") return [`${verb} ${task.title}`]
      const free = freeStarts(tasks, task.id, task.minutes).find((start) => start >= now / 60)
      return free === undefined ? [] : [`put ${task.title} at ${clock(free)}`]
    })
    .filter((phrase) => phrase !== text)
    .slice(0, MOST)
}
