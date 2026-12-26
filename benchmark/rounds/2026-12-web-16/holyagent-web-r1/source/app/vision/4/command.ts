import {
  CATEGORY_IDS,
  type CategoryId,
  DAY_START,
  MAX_MINUTES,
  STEP,
  type Task,
} from "../../tide/data"
import { clashText } from "../../tide/placement"
import type { Planner } from "../../tide/planner"
import { clamp, clashAt, clockSpan, clockTime, lastStart, snap } from "../../tide/time"

/** What the command line says back: the last line it printed, and whether that was a refusal. */
export interface Reply {
  readonly text: string
  readonly ok: boolean
}

export const COMMANDS = [
  { verb: "add", rest: "call Ines 30m at 14:00 #people", does: "Add a task" },
  { verb: "start", rest: "sketch", does: "Punch a task" },
  { verb: "stop", rest: "", does: "Stop punching" },
  { verb: "move", rest: "lunch 13:30", does: "Move a task" },
  { verb: "done", rest: "lunch", does: "Finish a task" },
] as const

const TAKES_TASK = ["start", "done", "move", "unplace", "remove"] as const
const ALONE = ["stop", "pause", "day", "week"] as const

const ok = (text: string): Reply => ({ text, ok: true })
const no = (text: string): Reply => ({ text, ok: false })

const readTime = (text: string) => {
  const match = /(?:^|\s)(?:at\s+|@\s*)?(\d{1,2}):(\d{2})\s*$/i.exec(text)
  if (match === null) return undefined
  return {
    start: snap(Number(match[1]) * 60 + Number(match[2])),
    rest: text.slice(0, match.index).trim(),
  }
}

/** The one task whose name holds the words, the exact and the open ones first. */
const findTask = (tasks: ReadonlyArray<Task>, words: string) => {
  const wanted = words.trim().toLowerCase()
  if (wanted === "") return undefined
  const found = tasks.filter((task) => task.title.toLowerCase().includes(wanted))
  return (
    found.find((task) => task.title.toLowerCase() === wanted) ??
    found.find((task) => !task.done) ??
    found[0]
  )
}

const whyNot = (tasks: ReadonlyArray<Task>, id: string, start: number, minutes: number) => {
  if (start < DAY_START || start > lastStart(minutes))
    return `The card runs from ${clockTime(DAY_START)} to 24:00`
  const clash = clashAt(tasks, id, start, minutes)
  return clash === undefined ? undefined : clashText(clash)
}

const add = (text: string, planner: Planner): Reply => {
  let title = text
  let category: CategoryId = "admin"
  const tag = /#(\w+)/.exec(title)
  if (tag !== null) {
    const found = CATEGORY_IDS.find((id) => id === tag[1]?.toLowerCase())
    if (found === undefined) return no(`Use one of #${CATEGORY_IDS.join(" #")}`)
    category = found
    title = title.replace(tag[0], "").trim()
  }
  const time = readTime(title)
  if (time !== undefined) title = time.rest
  let minutes = 30
  const span = /(?:^|\s)(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?\s*$/i.exec(title)
  if (span !== null && span[0].trim() !== "") {
    const wanted = Number(span[1] ?? 0) * 60 + Number(span[2] ?? 0)
    minutes = clamp(snap(wanted), STEP, MAX_MINUTES)
    title = title.slice(0, span.index).trim()
  }
  title = title.replace(/^["“]|["”]$/g, "").trim()
  if (title === "") return no("Type a name after add")
  const start = time?.start ?? null
  if (start !== null) {
    const reason = whyNot(planner.tasks, "", start, minutes)
    if (reason !== undefined) return no(reason)
  }
  planner.add({ title, category, minutes, start })
  return ok(
    start === null
      ? `Added ${title}, ${minutes} min, to the queue`
      : `Added ${title} at ${clockSpan(start, minutes)}`,
  )
}

/** Runs one typed phrase against the planner and says what came of it. */
export const run = (
  phrase: string,
  planner: Planner,
  show: (view: "day" | "week") => void,
): Reply => {
  const [verb = "", ...words] = phrase.trim().split(/\s+/)
  const rest = words.join(" ")
  switch (verb.toLowerCase()) {
    case "":
      return no("Type a command, such as start sketch")
    case "add":
      return add(rest, planner)
    case "stop":
    case "pause": {
      const { timed } = planner
      if (timed === undefined) return no("Nothing is running")
      if (verb.toLowerCase() === "stop") planner.stop()
      else planner.pause()
      return ok(`${verb.toLowerCase() === "stop" ? "Stopped" : "Paused"} ${timed.title}`)
    }
    case "day":
    case "week":
      show(verb.toLowerCase() === "day" ? "day" : "week")
      return ok(`Showing the ${verb.toLowerCase()}`)
    case "start":
    case "done":
    case "unplace":
    case "remove":
    case "move": {
      const time = verb.toLowerCase() === "move" ? readTime(rest) : undefined
      const task = findTask(planner.tasks, time?.rest ?? rest)
      if (task === undefined)
        return no(rest === "" ? `Type a task after ${verb}` : `No task matches ${rest}`)
      if (verb.toLowerCase() === "start") {
        planner.start(task.id)
        return ok(`Punching ${task.title}`)
      }
      if (verb.toLowerCase() === "done") {
        if (!task.done) planner.toggleDone(task.id)
        return ok(`Done: ${task.title}`)
      }
      if (verb.toLowerCase() === "unplace") {
        planner.unplace(task.id)
        return ok(`${task.title} is back in the queue`)
      }
      if (verb.toLowerCase() === "remove") {
        planner.remove(task.id)
        return ok(`Removed ${task.title}`)
      }
      if (time === undefined) return no("Type a time too, such as move lunch 13:30")
      const reason = whyNot(planner.tasks, task.id, time.start, task.minutes)
      if (reason !== undefined) return no(reason)
      planner.place(task.id, time.start)
      return ok(`Moved ${task.title} to ${clockSpan(time.start, task.minutes)}`)
    }
    default:
      return no(`${verb} is not a command. Try add, start, stop, move or done`)
  }
}

/** Phrases that complete what is typed so far. */
export const suggest = (typed: string, tasks: ReadonlyArray<Task>): ReadonlyArray<string> => {
  const text = typed.trimStart().toLowerCase()
  const verb = TAKES_TASK.find((name) => text.startsWith(`${name} `))
  if (verb !== undefined) {
    const words = text.slice(verb.length + 1).trim()
    return tasks
      .filter((task) => !task.done && task.title.toLowerCase().includes(words))
      .slice(0, 6)
      .map((task) => `${verb} ${task.title}${verb === "move" ? " " : ""}`)
      .filter((phrase) => phrase.trim().toLowerCase() !== text.trim())
  }
  return ["add ", ...TAKES_TASK.map((name) => `${name} `), ...ALONE].filter(
    (phrase) => phrase.startsWith(text) && phrase.trim() !== text.trim(),
  )
}
