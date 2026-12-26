import {
  CATEGORIES,
  type CategoryId,
  DAY_END,
  DAY_START,
  LENGTHS,
  STEP,
  type Task,
} from "../../../lib/tide/model"

/** What a typed line asks for. A task that is not named is the selected one. */
export type Command =
  | {
      readonly type: "add"
      readonly title: string
      readonly category: CategoryId
      readonly minutes: number
      readonly start: number | null
    }
  | { readonly type: "start" | "done" | "queue" | "remove" | "edit"; readonly task: Task }
  | { readonly type: "move"; readonly task: Task; readonly start: number }
  | { readonly type: "pause" | "stop" | "day" | "week" | "help" }
  | { readonly type: "error"; readonly text: string }

/** The commands as the page lists them: the word, what follows it, and what it does. */
export const COMMANDS = [
  { word: "add", rest: "name 45m at 16:00", about: "New task" },
  { word: "start", rest: "name", about: "Run the timer" },
  { word: "pause", rest: "", about: "Hold the timer" },
  { word: "stop", rest: "", about: "End the focus" },
  { word: "move", rest: "name 15:00", about: "Punch a slot" },
  { word: "queue", rest: "name", about: "Take off the card" },
  { word: "done", rest: "name", about: "Mark done" },
  { word: "remove", rest: "name", about: "Remove a task" },
] as const

const error = (text: string): Command => ({ type: "error", text })

const TIME = /(?:^|\s)(?:at|to)?\s*(\d{1,2}):(\d{2})(?=\s|$)|(?:^|\s)(?:at|to)\s+(\d{1,2})(?=\s|$)/i
const LENGTH =
  /(?:^|\s)(?:(\d+(?:\.\d+)?)\s*h(?:ours?)?)?\s*(?:(\d+)\s*m(?:in(?:utes)?)?)?(?=\s|$)/gi
const TAG = /(?:^|\s)#(\w+)/

/** Takes the first match of `pattern` out of a text. */
const cut = (text: string, pattern: RegExp) => {
  const match = pattern.exec(text)
  if (match === null) return { match: null, rest: text }
  return {
    match,
    rest: `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`
      .replaceAll(/\s+/g, " ")
      .trim(),
  }
}

const timeOf = (match: RegExpExecArray) =>
  Number(match[1] ?? match[3]) * 60 + Math.round(Number(match[2] ?? 0) / STEP) * STEP

const lengthOf = (text: string) => {
  for (const match of text.matchAll(LENGTH)) {
    if (match[1] === undefined && match[2] === undefined) continue
    return {
      minutes: Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0),
      rest: text.replace(match[0], " ").replaceAll(/\s+/g, " ").trim(),
    }
  }
  return { minutes: 30, rest: text }
}

const named = (text: string, tasks: ReadonlyArray<Task>, selected: Task | undefined) => {
  const wanted = text.toLowerCase().trim()
  if (wanted === "") return selected
  // What is still open comes first, as that is what a command is most often about.
  const order = [...tasks.filter(({ done }) => !done), ...tasks.filter(({ done }) => done)]
  const starts = order.find((task) => task.title.toLowerCase().startsWith(wanted))
  const words = wanted.split(" ")
  return (
    starts ?? order.find((task) => words.every((word) => task.title.toLowerCase().includes(word)))
  )
}

const outside = (start: number, minutes: number) => start < DAY_START || start + minutes > DAY_END

/** Reads one typed line against the tasks of the day. */
export const readCommand = (
  line: string,
  tasks: ReadonlyArray<Task>,
  selected: Task | undefined,
): Command => {
  const text = line.trim().replaceAll(/\s+/g, " ")
  const [first = "", ...others] = text.split(" ")
  const word = first.toLowerCase()
  const rest = others.join(" ")
  switch (word) {
    case "add": {
      const tag = cut(rest, TAG)
      const time = cut(tag.rest, TIME)
      const size = lengthOf(time.rest)
      const start = time.match === null ? null : timeOf(time.match)
      const wanted = tag.match?.[1]?.toLowerCase()
      const category = CATEGORIES.find(
        ({ id, name }) => id === wanted || name.toLowerCase() === wanted,
      )
      const minutes = Math.min(
        LENGTHS.max,
        Math.max(LENGTHS.min, Math.round(size.minutes / STEP) * STEP),
      )
      if (size.rest === "") return error("Name the task, such as: add call the framer 30m")
      if (wanted !== undefined && category === undefined)
        return error(
          `No category #${wanted}. Use ${CATEGORIES.map(({ id }) => `#${id}`).join(" ")}`,
        )
      if (start !== null && outside(start, minutes))
        return error("The card runs from 06:00 to 00:00")
      return {
        type: "add",
        title: size.rest.charAt(0).toUpperCase() + size.rest.slice(1),
        category: category?.id ?? "craft",
        minutes,
        start,
      }
    }
    case "move": {
      const time = cut(rest, TIME)
      if (time.match === null) return error("Say when, such as: move print shop 15:00")
      const task = named(time.rest, tasks, selected)
      if (task === undefined) return error(`No task matches "${time.rest}"`)
      const start = timeOf(time.match)
      if (outside(start, task.minutes)) return error("The card runs from 06:00 to 00:00")
      return { type: "move", task, start }
    }
    case "start":
    case "done":
    case "queue":
    case "edit":
    case "remove": {
      const task = named(rest, tasks, selected)
      return task === undefined
        ? error(rest === "" ? "No task is selected" : `No task matches "${rest}"`)
        : { type: word, task }
    }
    case "pause":
    case "stop":
    case "day":
    case "week":
    case "help":
      return { type: word }
    default:
      return error(`"${first}" is not a command. Type help to see them`)
  }
}
