import { CATEGORIES, type Category, CATEGORY_NAMES, type Task } from "../../../lib/example-data"
import { conflictAt, type Planner } from "../../../lib/planner"
import { clamp, clock, DAY_END, DAY_START, duration, QUARTER, snap } from "../../../lib/time"

/** What the command line answers. */
export interface Reply {
  readonly text: string
  readonly failed: boolean
}

export const VERBS = [
  "add",
  "start",
  "pause",
  "stop",
  "done",
  "move",
  "queue",
  "remove",
  "card",
  "week",
] as const
/** The verbs that go on with the name of a task. */
const TAKES_TASK = ["start", "done", "move", "queue", "remove"]

/** The commands shown beside the queue; pressing one puts it on the command line. */
export const EXAMPLES = [
  { text: "add Water the plants 15m at 17:00", says: "Punch in a task" },
  { text: "start audio", says: "Start its timer" },
  { text: "stop", says: "Stop the timer" },
  { text: "move tap 19:30", says: "Give it a time" },
  { text: "done email", says: "Mark it done" },
] as const

const ok = (text: string): Reply => ({ text, failed: false })
const fail = (text: string): Reply => ({ text, failed: true })

const findTask = (tasks: ReadonlyArray<Task>, words: string) => {
  const wanted = words.trim().toLowerCase()
  if (wanted === "") return undefined
  const hits = tasks.filter(({ title }) => title.toLowerCase().includes(wanted))
  return hits.find(({ done }) => !done) ?? hits[0]
}

const minutesIn = (text: string) => {
  const match = /^(?:(\d+)h)?(?:(\d+)m?)?$/i.exec(text)
  if (match === null || (match[1] === undefined && match[2] === undefined)) return null
  return clamp(snap(Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0)), QUARTER, 240)
}

const timeIn = (text: string) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text)
  return match === null ? null : snap(Number(match[1]) * 60 + Number(match[2]))
}

const TIME_AT_END = /\s+(?:(?:at|to)\s+)?(\d{1,2}:\d{2})$/i

const add = (planner: Planner, words: string): Reply => {
  let rest = ` ${words}`
  let start: number | null = null
  let minutes = 30
  let category: Category = "admin"
  // The time, the length and the kind may stand in any order after the name.
  for (let found = true; found;) {
    found = false
    const time = TIME_AT_END.exec(rest)
    const length = /\s+((?:\d+h)?(?:\d+m)|\d+h)$/i.exec(rest)
    const kind = /\s+#(\w+)$/.exec(rest)
    const hit = time ?? length ?? kind
    if (hit === null) break
    found = true
    rest = rest.slice(0, hit.index)
    if (time !== null) start = timeIn(time[1] ?? "")
    else if (length !== null) minutes = minutesIn(length[1] ?? "") ?? minutes
    else {
      const wanted = (kind?.[1] ?? "").toLowerCase()
      const known = CATEGORIES.find(
        (one) => one === wanted || CATEGORY_NAMES[one].toLowerCase().startsWith(wanted),
      )
      if (known === undefined)
        return fail(`No kind #${wanted}. Use ${CATEGORIES.map((one) => `#${one}`).join(" ")}`)
      category = known
    }
  }
  const title = rest.trim()
  if (title === "") return fail("Say what to add: add Water the plants 15m at 17:00")
  if (start !== null) {
    if (start < DAY_START || start + minutes > DAY_END)
      return fail(`The card runs from ${clock(DAY_START)} to ${clock(DAY_END)}`)
    const conflict = conflictAt(planner.get().tasks, null, start, minutes)
    if (conflict !== undefined)
      return fail(`${clock(start)} is taken by ${conflict.title}. Try another time`)
  }
  planner.add({ title, category, minutes, start })
  return ok(
    `Added ${title}, ${duration(minutes)}, ${start === null ? "to the queue" : `at ${clock(start)}`}`,
  )
}

/** Carries out one typed phrase, and says what it did or why it could not. */
export const run = (
  planner: Planner,
  line: string,
  show: (view: "card" | "week") => void,
): Reply => {
  const [verb = "", ...others] = line.trim().split(/\s+/)
  const words = others.join(" ")
  const { tasks, timer } = planner.get()
  switch (verb.toLowerCase()) {
    case "":
      return fail("Type a command, such as: start audio")
    case "add":
      return add(planner, words)
    case "week":
    case "card":
      show(verb.toLowerCase() === "week" ? "week" : "card")
      return ok(verb.toLowerCase() === "week" ? "The week, seven cards" : "Today's card")
    case "pause":
    case "stop": {
      if (timer.id === null) return fail("The timer is not running")
      const title = tasks.find(({ id }) => id === timer.id)?.title ?? ""
      if (verb.toLowerCase() === "pause") planner.pauseFocus()
      else planner.stopFocus()
      return ok(`${verb.toLowerCase() === "pause" ? "Paused" : "Stopped"} ${title}`)
    }
    case "start": {
      const task =
        words === ""
          ? tasks.find(({ id }) => id === planner.get().selected)
          : findTask(tasks, words)
      if (task === undefined) return fail(`No task called "${words}"`)
      if (task.done) return fail(`${task.title} is done already`)
      planner.startFocus(task.id)
      return planner.get().timer.id === task.id && planner.get().timer.since !== null
        ? ok(`Punching ${task.title}`)
        : fail(planner.get().notice?.text ?? `Could not start ${task.title}`)
    }
    case "done":
    case "queue":
    case "remove": {
      const task = findTask(tasks, words)
      if (task === undefined) return fail(`No task called "${words}"`)
      if (verb.toLowerCase() === "remove") {
        planner.remove(task.id)
        return ok(`Removed ${task.title}`)
      }
      if (verb.toLowerCase() === "queue") {
        planner.unschedule(task.id)
        return ok(`${task.title} is back in the queue`)
      }
      if (!task.done) planner.toggleDone(task.id)
      return ok(`Done: ${task.title}`)
    }
    case "move": {
      const time = TIME_AT_END.exec(` ${words}`)
      const start = timeIn(time?.[1] ?? "")
      if (time === null || start === null) return fail("Say when: move tap 19:30")
      const name = ` ${words}`.slice(0, time.index)
      const task = findTask(tasks, name)
      if (task === undefined) return fail(`No task called "${name.trim()}"`)
      return planner.schedule(task.id, start)
        ? ok(`${task.title} is on the card at ${clock(start)}`)
        : fail(planner.get().notice?.text ?? "It does not fit there")
    }
    default:
      return fail(`No command "${verb}". Try: ${VERBS.slice(0, 6).join(", ")}`)
  }
}

/** What could follow what has been typed. */
export const suggest = (tasks: ReadonlyArray<Task>, line: string): ReadonlyArray<string> => {
  const typed = line.trimStart().toLowerCase()
  const [verb = "", ...others] = typed.split(/\s+/)
  if (!typed.includes(" ")) return VERBS.filter((one) => one.startsWith(typed) && one !== typed)
  if (!TAKES_TASK.includes(verb)) return []
  const words = others.join(" ")
  return tasks
    .filter(({ title, done }) => !done && title.toLowerCase().includes(words))
    .map(({ title }) => `${verb} ${title}`)
    .filter((one) => one.toLowerCase() !== typed.trimEnd())
    .slice(0, 6)
}
