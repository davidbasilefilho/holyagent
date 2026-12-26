import { CATEGORIES, DAY_END, DAY_START, STEP, type Task } from "../../tide/data"
import { clashAt, clashReason, type Draft } from "../../tide/state"
import { clock } from "../../tide/time"

/** A typed phrase, understood. */
export type Command =
  | { readonly kind: "add"; readonly draft: Draft }
  | { readonly kind: "start"; readonly task: Task }
  | { readonly kind: "done"; readonly task: Task }
  | { readonly kind: "move"; readonly task: Task; readonly start: number }
  | { readonly kind: "back"; readonly task: Task }
  | { readonly kind: "remove"; readonly task: Task }
  | { readonly kind: "pause" }
  | { readonly kind: "stop" }
  | { readonly kind: "view"; readonly view: "day" | "week" }
  | { readonly kind: "wrong"; readonly why: string }

/** The commands the panel lists, each with an example that works as it stands. */
export const COMMANDS: ReadonlyArray<{ readonly example: string; readonly does: string }> = [
  { example: "add Buy stamps 15 at 16:30", does: "new task" },
  { example: "start 3", does: "run the timer" },
  { example: "pause", does: "hold it" },
  { example: "stop", does: "end it" },
  { example: "done 3", does: "finish a task" },
  { example: "move 9 11:30", does: "punch it in" },
  { example: "back 4", does: "return to queue" },
]

const wrong = (why: string): Command => ({ kind: "wrong", why })

/** "14", "14:30" or "2:30pm" as minutes from midnight. */
const timeOf = (text: string) => {
  const match = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(text.trim())
  if (match === null) return undefined
  const hour = Number(match[1])
  const minute = Number(match[2] ?? 0)
  if (hour > 23 || minute > 59) return undefined
  const half = match[3]?.toLowerCase()
  const full = half === "pm" && hour < 12 ? hour + 12 : half === "am" && hour === 12 ? 0 : hour
  return Math.round((full * 60 + minute) / STEP) * STEP
}

/** "45", "45m", "1h" or "1h30" as minutes. */
const lengthOf = (text: string) => {
  const hours = /^(\d{1,2})h(?:(\d{1,2})m?)?$/i.exec(text)
  if (hours !== null) return Number(hours[1]) * 60 + Number(hours[2] ?? 0)
  const minutes = /^(\d{1,3})(?:m|min)?$/i.exec(text)
  return minutes === null ? undefined : Number(minutes[1])
}

const taskOf = (tasks: ReadonlyArray<Task>, text: string) => {
  const number = /^\d+/.exec(text)?.[0]
  const words = text.toLowerCase()
  return number === undefined
    ? words === ""
      ? undefined
      : tasks.find((task) => task.title.toLowerCase().includes(words))
    : tasks.find((task) => task.number === Number(number))
}

/** Why a task cannot take a slot, or undefined when it can. */
const refusal = (
  tasks: ReadonlyArray<Task>,
  slot: { readonly id: string | null; readonly minutes: number },
  start: number,
) => {
  if (start < DAY_START || start + slot.minutes > DAY_END)
    return `The card runs from ${clock(DAY_START)} to ${clock(DAY_END)}`
  const clash = clashAt(tasks, slot, start)
  return clash === undefined ? undefined : clashReason(clash)
}

const parseAdd = (rest: string, tasks: ReadonlyArray<Task>): Command => {
  let text = rest
  const kind = CATEGORIES.find(({ id }) => new RegExp(`#${id}\\b`, "i").test(text))
  text = text.replace(/#\w+/g, " ").trim()

  const when = /(?:^|\s)(?:at|@)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*$/i.exec(text)
  const start = when === null ? null : timeOf(when[1] ?? "")
  if (start === undefined) return wrong(`${when?.[1]} is not a time. Try 14:30`)
  if (when !== null) text = text.slice(0, when.index).trim()

  const last = text.split(/\s+/).at(-1) ?? ""
  const given = lengthOf(last)
  if (given !== undefined) text = text.slice(0, text.length - last.length).trim()
  const minutes = Math.min(240, Math.max(STEP, Math.round((given ?? 30) / STEP) * STEP))

  if (text === "") return wrong("Name the task, as in: add Buy stamps 15 at 16:30")
  const why = start === null ? undefined : refusal(tasks, { id: null, minutes }, start)
  if (why !== undefined) return wrong(why)
  return {
    kind: "add",
    draft: { title: text.slice(0, 80), category: kind?.id ?? "admin", minutes, start },
  }
}

/** Reads a typed phrase. */
export const parse = (text: string, tasks: ReadonlyArray<Task>): Command => {
  const [verb = "", ...words] = text.trim().split(/\s+/)
  const rest = words.join(" ")
  const named = (then: (task: Task) => Command) => {
    const task = taskOf(tasks, rest)
    if (rest === "") return wrong(`Say which task, as in: ${verb} 3`)
    return task === undefined ? wrong(`No task matches ${rest}`) : then(task)
  }
  switch (verb.toLowerCase()) {
    case "add":
    case "new":
      return parseAdd(rest, tasks)
    case "start":
    case "run":
      return named((task) => ({ kind: "start", task }))
    case "done":
      return named((task) => ({ kind: "done", task }))
    case "back":
      return named((task) => ({ kind: "back", task }))
    case "remove":
    case "delete":
      return named((task) => ({ kind: "remove", task }))
    case "move":
    case "punch": {
      const time = words.at(-1) ?? ""
      const start = words.length < 2 ? undefined : timeOf(time)
      if (start === undefined) return wrong("Say which task and when, as in: move 9 11:30")
      const task = taskOf(
        tasks,
        words
          .slice(0, -1)
          .filter((word) => word !== "to")
          .join(" "),
      )
      if (task === undefined) return wrong(`No task matches ${words.slice(0, -1).join(" ")}`)
      const why = refusal(tasks, task, start)
      return why === undefined ? { kind: "move", task, start } : wrong(why)
    }
    case "pause":
      return { kind: "pause" }
    case "stop":
      return { kind: "stop" }
    case "day":
    case "week":
      return { kind: "view", view: verb.toLowerCase() === "day" ? "day" : "week" }
    default:
      return wrong(
        `${verb} is not a command. Try add, start, pause, stop, done, move, back or week`,
      )
  }
}

/** Phrases that finish what is being typed. */
export const suggest = (text: string, tasks: ReadonlyArray<Task>): ReadonlyArray<string> => {
  const typed = text.trimStart().toLowerCase()
  if (typed === "" || typed.startsWith("add ")) return []
  const open = tasks.filter((task) => !task.done)
  const phrases = [
    "add ",
    "pause",
    "stop",
    "week",
    "day",
    ...["start", "done", "move", "remove"].flatMap((verb) =>
      open.map((task) => `${verb} ${task.number} ${task.title}`),
    ),
    ...open
      .filter((task) => task.start !== null)
      .map((task) => `back ${task.number} ${task.title}`),
  ]
  const [verb = "", ...rest] = typed.split(/\s+/)
  const about = rest.join(" ")
  return phrases
    .filter((phrase) => {
      const lower = phrase.toLowerCase()
      return (
        lower !== typed &&
        (about === ""
          ? lower.startsWith(verb)
          : lower.startsWith(`${verb} `) && lower.includes(about))
      )
    })
    .slice(0, 7)
}
