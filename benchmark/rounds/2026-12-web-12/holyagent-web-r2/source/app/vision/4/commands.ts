import {
  CATEGORIES,
  type CategoryId,
  DAY_END,
  DAY_START,
  type Draft,
  MAX_MINUTES,
  STEP,
  type Task,
} from "../../tide/data"
import { clock } from "../../tide/plan"

/** The commands the line takes, each with the shape of what follows it. */
export const COMMANDS = [
  { verb: "add", rest: "<task> 30m home 15:00", what: "Add a task" },
  { verb: "start", rest: "<task>", what: "Start the timer" },
  { verb: "pause", rest: "", what: "Pause it" },
  { verb: "stop", rest: "", what: "Stop it" },
  { verb: "done", rest: "<task>", what: "Mark it done" },
  { verb: "move", rest: "<task> 15:00", what: "Punch it in at a time" },
  { verb: "queue", rest: "<task>", what: "Send it back to the queue" },
  { verb: "remove", rest: "<task>", what: "Remove it" },
  { verb: "week", rest: "", what: "Show the week" },
  { verb: "day", rest: "", what: "Show the day" },
] as const

export type Verb = (typeof COMMANDS)[number]["verb"]

/** What a typed line asks for, or why it cannot be done, in words that say what to type instead. */
export type Order =
  | { readonly kind: "add"; readonly draft: Draft }
  | {
      readonly kind: "task"
      readonly verb: "start" | "done" | "queue" | "remove"
      readonly id: string
    }
  | { readonly kind: "move"; readonly id: string; readonly start: number }
  | { readonly kind: "plain"; readonly verb: "pause" | "stop" | "start" | "week" | "day" }
  | { readonly kind: "wrong"; readonly why: string }

const wrong = (why: string): Order => ({ kind: "wrong", why })

/** Finds the task a phrase means: every typed word must begin a word of its title. */
const find = (tasks: ReadonlyArray<Task>, phrase: string) => {
  const words = phrase.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return undefined
  const fits = tasks.filter(({ title }) => {
    const parts = title.toLowerCase().split(/\s+/)
    return words.every((word) => parts.some((part) => part.startsWith(word)))
  })
  return fits.find((task) => !task.done) ?? fits[0]
}

/** Takes a time of day (`15:00`, `at 15:00`) off the end or middle of a phrase. */
const takeTime = (phrase: string) => {
  const match = /(?:^|\s)(?:at\s+)?(\d{1,2}):(\d{2})(?=\s|$)/i.exec(phrase)
  if (match === null) return { rest: phrase, time: null }
  const minutes = Number(match[1]) * 60 + Number(match[2])
  return {
    rest: phrase.replace(match[0], " ").trim(),
    time: Math.round(minutes / STEP) * STEP,
  }
}

/** Takes a length (`45m`, `1h`, `1h30`) out of a phrase. */
const takeLength = (phrase: string) => {
  const match = /(?:^|\s)(?:(\d+)h(\d{1,2})?m?|(\d+)\s?m(?:in)?)(?=\s|$)/i.exec(phrase)
  if (match === null) return { rest: phrase, minutes: 30 }
  const minutes =
    match[3] === undefined ? Number(match[1]) * 60 + Number(match[2] ?? 0) : Number(match[3])
  return {
    rest: phrase.replace(match[0], " ").trim(),
    minutes: Math.min(MAX_MINUTES, Math.max(STEP, Math.round(minutes / STEP) * STEP)),
  }
}

const takeCategory = (phrase: string): { readonly rest: string; readonly category: CategoryId } => {
  const words = phrase.split(/\s+/)
  const last = words.at(-1)?.toLowerCase()
  const category = CATEGORIES.find(({ id }) => id === last)
  return category === undefined || words.length === 1
    ? { rest: phrase, category: "work" }
    : { rest: words.slice(0, -1).join(" "), category: category.id }
}

const outside = (start: number, minutes: number) => start < DAY_START || start + minutes > DAY_END

/** Reads one typed line against the tasks there are. */
export const read = (line: string, tasks: ReadonlyArray<Task>): Order => {
  const [head = "", ...tail] = line.trim().split(/\s+/)
  const verb = head.toLowerCase()
  const rest = tail.join(" ")
  switch (verb) {
    case "":
      return wrong("Type a command, such as: add buy stamps 15m")
    case "add": {
      const timed = takeTime(rest)
      const sized = takeLength(timed.rest)
      const sorted = takeCategory(sized.rest)
      if (sorted.rest === "") return wrong("Name the task, such as: add buy stamps 15m")
      if (timed.time !== null && outside(timed.time, sized.minutes))
        return wrong(`The card runs from ${clock(DAY_START)} to 24:00`)
      return {
        kind: "add",
        draft: {
          title: sorted.rest.charAt(0).toUpperCase() + sorted.rest.slice(1),
          category: sorted.category,
          minutes: sized.minutes,
          start: timed.time,
        },
      }
    }
    case "move": {
      const { rest: phrase, time } = takeTime(rest)
      const task = find(tasks, phrase)
      if (task === undefined) return wrong(`No task matches “${phrase}”`)
      if (time === null) return wrong("Give a time too, such as: move dentist 15:00")
      if (outside(time, task.minutes))
        return wrong(`The card runs from ${clock(DAY_START)} to 24:00`)
      return { kind: "move", id: task.id, start: time }
    }
    case "start":
    case "done":
    case "queue":
    case "remove": {
      if (rest === "" && verb === "start") return { kind: "plain", verb }
      const task = find(tasks, rest)
      if (task === undefined)
        return wrong(rest === "" ? `Name the task to ${verb}` : `No task matches “${rest}”`)
      return { kind: "task", verb, id: task.id }
    }
    case "pause":
    case "stop":
    case "week":
    case "day":
      return { kind: "plain", verb }
    default:
      return wrong(`“${head}” is not a command. Try add, start, stop or done`)
  }
}

/** What could be typed next: a command, or a task for the command already there. */
export const suggest = (line: string, tasks: ReadonlyArray<Task>): ReadonlyArray<string> => {
  const text = line.trimStart().toLowerCase()
  const space = text.indexOf(" ")
  if (space === -1)
    return COMMANDS.filter(({ verb }) => verb.startsWith(text)).map(({ verb, rest }) =>
      rest === "" ? verb : `${verb} `,
    )
  const verb = text.slice(0, space)
  const phrase = text.slice(space + 1)
  const fits: Readonly<Record<string, (task: Task) => boolean>> = {
    start: (task) => !task.done,
    done: (task) => !task.done,
    move: () => true,
    queue: (task) => task.start !== null,
    remove: () => true,
  }
  const allowed = fits[verb]
  if (allowed === undefined) return []
  return tasks
    .filter((task) => allowed(task) && task.title.toLowerCase().includes(phrase))
    .map((task) => `${verb} ${task.title}${verb === "move" ? " " : ""}`)
    .filter((suggestion) => suggestion.toLowerCase() !== text)
    .slice(0, 7)
}
