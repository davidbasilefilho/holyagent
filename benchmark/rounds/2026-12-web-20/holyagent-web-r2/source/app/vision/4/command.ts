import { CATEGORIES, type CategoryId, STEP, type Task } from "../../tide/data"
import { blockerAt } from "../../tide/schedule"
import { clock, length } from "../../tide/time"
import type { Tide } from "../../tide/use-tide"

/** The commands of the line, each with an example that works as it stands. */
export const COMMANDS = [
  { verb: "add", example: "add Call the bank 30m", does: "add a task" },
  { verb: "start", example: "start Swim", does: "focus on it" },
  { verb: "pause", example: "pause", does: "hold the timer" },
  { verb: "stop", example: "stop", does: "end the focus" },
  { verb: "done", example: "done Stretch", does: "finish it" },
  { verb: "move", example: "move Swim 21:00", does: "set its hour" },
  { verb: "queue", example: "queue Swim", does: "take it off the card" },
  { verb: "remove", example: "remove Stretch", does: "drop it" },
  { verb: "undo", example: "undo", does: "bring it back" },
  { verb: "week", example: "week", does: "show the week" },
  { verb: "day", example: "day", does: "show the card" },
] as const

const TAKES_TASK = ["start", "done", "queue", "remove", "move"]
const STANDS_ALONE = ["pause", "stop", "undo", "week", "day"]

const LONGEST = 240

const findTask = (tasks: ReadonlyArray<Task>, words: string) => {
  const wanted = words.trim().toLowerCase()
  if (wanted === "") return null
  const named = (test: (title: string) => boolean) =>
    tasks.find((task) => test(task.title.toLowerCase().replaceAll("’", "'"))) ?? null
  const plain = wanted.replaceAll("’", "'")
  return (
    named((title) => title === plain) ??
    named((title) => title.startsWith(plain)) ??
    named((title) => title.includes(plain))
  )
}

/** Takes the first match of `pattern` out of `text`. */
const take = (text: string, pattern: RegExp) => {
  const match = pattern.exec(text)
  return match === null ? null : { match, rest: text.replace(match[0], " ") }
}

const TIME = /(?:^|\s)(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s|$)/i
const HOURS = /(?:^|\s)(\d+)\s*h(?:\s*(\d+)\s*m?)?(?=\s|$)/i
const MINUTES = /(?:^|\s)(\d+)\s*m(?:in)?(?=\s|$)/i
const KIND = /(?:^|\s)#(\w+)/

/** Reads "Call the bank 30m at 14:00 #people" into the parts of a task. */
export const readTask = (text: string) => {
  let rest = text
  let start: number | null = null
  let minutes = 30
  let category: CategoryId = "making"
  const time = take(rest, TIME)
  if (time) {
    rest = time.rest
    start = Math.round((Number(time.match[1]) * 60 + Number(time.match[2])) / STEP) * STEP
  }
  const hours = take(rest, HOURS)
  const short = hours === null ? take(rest, MINUTES) : null
  if (hours) {
    rest = hours.rest
    minutes = Number(hours.match[1]) * 60 + Number(hours.match[2] ?? 0)
  } else if (short) {
    rest = short.rest
    minutes = Number(short.match[1])
  }
  const kind = take(rest, KIND)
  if (kind) {
    rest = kind.rest
    category =
      CATEGORIES.find(({ id }) => id.startsWith(kind.match[1]?.toLowerCase() ?? ""))?.id ?? category
  }
  return {
    title: rest.replaceAll(/\s+/g, " ").trim(),
    minutes: Math.min(LONGEST, Math.max(STEP, Math.round(minutes / STEP) * STEP)),
    start,
    category,
  }
}

const split = (line: string) => {
  const [verb = "", ...words] = line.trim().split(/\s+/)
  return { verb: verb.toLowerCase(), rest: words.join(" ") }
}

/** What could complete a line that is being typed. */
export const suggestionsFor = (line: string, tide: Tide): ReadonlyArray<string> => {
  const { verb, rest } = split(line)
  const verbs = COMMANDS.map((command) => command.verb)
  if (rest === "" && !line.endsWith(" "))
    return verbs.filter((candidate) => candidate.startsWith(verb) && candidate !== verb)
  if (!TAKES_TASK.includes(verb)) return []
  const wanted = rest.toLowerCase()
  return tide.tasks
    .filter((task) => !(task.done && (verb === "start" || verb === "done")))
    .filter((task) => verb !== "queue" || task.start !== null)
    .filter((task) => task.title.toLowerCase().includes(wanted))
    .map((task) => `${verb} ${task.title}`)
    .filter((candidate) => candidate.toLowerCase() !== line.trim().toLowerCase())
    .slice(0, 7)
}

/** Whether a line can run as it stands, so choosing it from the list runs it. */
export const isWhole = (line: string) => {
  const { verb, rest } = split(line)
  return (
    STANDS_ALONE.includes(verb) || (TAKES_TASK.includes(verb) && verb !== "move" && rest !== "")
  )
}

/** Runs one line against the day. Gives whether it was understood, so the line can be cleared. */
export const run = (line: string, tide: Tide, show: (view: "card" | "week") => void) => {
  const { verb, rest } = split(line)
  const refuse = (text: string) => {
    tide.say(text, { tone: "problem" })
    return false
  }
  const ran = (act: () => void) => {
    act()
    return true
  }

  if (verb === "") return refuse("Type a command, such as start Swim")
  if (verb === "week") return ran(() => show("week"))
  if (verb === "day") return ran(() => show("card"))
  if (verb === "undo") return ran(tide.undo)
  if (verb === "pause")
    return tide.running ? ran(tide.pause) : refuse("No focus is running, so there is none to pause")
  if (verb === "stop")
    return tide.timer ? ran(tide.stop) : refuse("No focus is running, so there is none to stop")

  if (verb === "add") {
    const draft = readTask(rest)
    if (draft.title === "") return refuse("Name the task, such as add Call the bank 30m")
    const taken =
      draft.start === null ? null : blockerAt(tide.tasks, null, draft.start, draft.minutes)
    if (draft.start !== null && (taken || draft.start < tide.dayStart))
      return refuse(
        `${taken ? `${taken.title} is` : "The night is"} at ${clock(draft.start)}, so ${length(draft.minutes)} does not fit there`,
      )
    return ran(() => tide.add(draft))
  }

  if (!TAKES_TASK.includes(verb))
    return refuse(`There is no command ${verb}. Try add, start, stop, done or move`)

  const time = verb === "move" ? take(rest, TIME) : null
  const task = findTask(tide.tasks, time?.rest ?? rest) ?? (rest === "" ? tide.focusTarget : null)
  if (task === null) return refuse(`No task is called ${(time?.rest ?? rest).trim()}`)
  if (verb === "start") return ran(() => tide.start(task.id))
  if (verb === "queue") return ran(() => tide.unschedule(task.id))
  if (verb === "remove") return ran(() => tide.remove(task.id))
  if (verb === "done") {
    if (task.done) return refuse(`${task.title} is done already`)
    return ran(() => tide.toggleDone(task.id))
  }
  if (time === null) return ran(() => tide.beginPlacement(task.id))
  return ran(() => tide.schedule(task.id, Number(time.match[1]) * 60 + Number(time.match[2])))
}
