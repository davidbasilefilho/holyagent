import { CATEGORIES, type CategoryId } from "../../../tide/data"
import { conflictAt, type Planner, type Task } from "../../../tide/planner"
import { clock, DAY_END, DAY_START, duration, LONGEST, SLOT, span } from "../../../tide/time"

export interface Command {
  readonly usage: string
  readonly what: string
  /** What is typed into the line when the command is chosen from the list. */
  readonly fill: string
}

/** The commands as the list beside the card shows them. */
export const COMMANDS: ReadonlyArray<Command> = [
  { usage: "add call Ana 30m 16:00", what: "new task", fill: "add " },
  { usage: "start permit", what: "run the timer", fill: "start " },
  { usage: "pause", what: "or stop", fill: "pause" },
  { usage: "move lunch 11:30", what: "punch it elsewhere", fill: "move " },
  { usage: "done swim", what: "finish a task", fill: "done " },
  { usage: "drop swim", what: "back to the queue", fill: "drop " },
  { usage: "week", what: "or day", fill: "week" },
]

const HELP =
  "Commands: add, start, pause, stop, move, done, drop, edit, remove, undo, week, day, fast."

const minuteOf = (text: string) => {
  const match = /(?:^|\s)(?:at\s+)?(\d{1,2}):(\d{2})(?=\s|$)/.exec(text)
  if (match === null) return null
  const minute = Number(match[1]) * 60 + Number(match[2])
  return { minute: Math.round(minute / SLOT) * SLOT, text: match[0] }
}

const lengthOf = (text: string) => {
  const match = /(?:^|\s)(?:(\d+)\s*h(?:\s*(\d+))?|(\d+)\s*m(?:in)?)(?=\s|$)/i.exec(text)
  if (match === null) return null
  const minutes =
    match[3] === undefined ? Number(match[1]) * 60 + Number(match[2] ?? 0) : Number(match[3])
  return {
    minutes: Math.min(LONGEST, Math.max(SLOT, Math.ceil(minutes / SLOT) * SLOT)),
    text: match[0],
  }
}

const categoryOf = (text: string): { id: CategoryId; text: string } | null => {
  const match = /(?:^|\s)#(\w+)/.exec(text)
  const word = match?.[1]?.toLowerCase()
  const category = CATEGORIES.find(
    ({ id, name }) => word !== undefined && (id === word || name.toLowerCase().startsWith(word)),
  )
  return match === null || category === undefined ? null : { id: category.id, text: match[0] }
}

/** The task a few typed letters mean: one that starts with them, else one that has them inside. */
const taskOf = (planner: Planner, words: string): Task | undefined => {
  const wanted = words.trim().toLowerCase()
  if (wanted === "") return planner.selected
  const open = [
    ...planner.tasks.filter(({ done }) => !done),
    ...planner.tasks.filter(({ done }) => done),
  ]
  return (
    open.find(({ title }) => title.toLowerCase().startsWith(wanted)) ??
    open.find(({ title }) => title.toLowerCase().includes(wanted))
  )
}

const add = (planner: Planner, rest: string) => {
  const time = minuteOf(rest)
  const length = lengthOf(rest)
  const category = categoryOf(rest)
  const title = [time?.text, length?.text, category?.text]
    .reduce<string>((text, part) => (part === undefined ? text : text.replace(part, " ")), rest)
    .replaceAll(/\s+/g, " ")
    .trim()
  if (title === "") return "Give the task a name: add call Ana 30m 16:00"
  const minutes = length?.minutes ?? 30
  const start = time?.minute ?? null
  if (start !== null) {
    if (start < DAY_START || start + minutes > DAY_END)
      return `The card runs from ${clock(DAY_START)} to midnight. Choose another time.`
    const conflict = conflictAt(planner.tasks, null, start, minutes)
    if (conflict !== undefined) return `${clock(start)} is taken by “${conflict.title}”.`
  }
  const name = title.charAt(0).toUpperCase() + title.slice(1)
  planner.save(null, {
    title: name,
    category: category?.id ?? "deep",
    minutes,
    start,
  })
  return start === null
    ? `Queued “${name}”, ${duration(minutes)}.`
    : `Punched “${name}” at ${span(start, minutes)}.`
}

const move = (planner: Planner, rest: string) => {
  const time = minuteOf(rest)
  if (time === null) return "Say when: move lunch 11:30"
  const task = taskOf(planner, rest.replace(time.text, " "))
  if (task === undefined) return "No task by that name."
  if (time.minute < DAY_START || time.minute + task.minutes > DAY_END)
    return `The card runs from ${clock(DAY_START)} to midnight. Choose another time.`
  const conflict = conflictAt(planner.tasks, task.id, time.minute, task.minutes)
  if (conflict !== undefined) return `${clock(time.minute)} is taken by “${conflict.title}”.`
  planner.place(task.id, time.minute)
  return `Moved “${task.title}” to ${span(time.minute, task.minutes)}.`
}

/** Runs one typed line and gives what to answer. */
export const runCommand = (
  planner: Planner,
  line: string,
  show: (view: "day" | "week") => void,
): string => {
  const [verb = "", ...words] = line.trim().split(/\s+/)
  const rest = words.join(" ")
  const onTask = (act: (task: Task) => string) => {
    const task = taskOf(planner, rest)
    return task === undefined ? `No task called “${rest}”.` : act(task)
  }
  switch (verb.toLowerCase()) {
    case "":
      return HELP
    case "add":
      return add(planner, rest)
    case "move":
      return move(planner, rest)
    case "start":
      return onTask((task) => {
        if (task.done) return `“${task.title}” is already done.`
        planner.start(task.id)
        return `Punching “${task.title}”.`
      })
    case "pause":
      planner.pause()
      return planner.running ? "Paused." : "Nothing is running."
    case "stop":
      planner.stop()
      return planner.timer === null ? "Nothing is running." : "Stopped. The punched slots stay."
    case "done":
      return onTask((task) => {
        if (task.done) return `“${task.title}” is already done.`
        planner.toggleDone(task.id)
        return `Done: “${task.title}”.`
      })
    case "drop":
      return onTask((task) => {
        if (task.start === null) return `“${task.title}” is already in the queue.`
        planner.unschedule(task.id)
        return `“${task.title}” is back in the queue.`
      })
    case "edit":
      return onTask((task) => {
        planner.edit(task.id)
        return `Editing “${task.title}”.`
      })
    case "remove":
      return onTask((task) => {
        planner.remove(task.id)
        return `Removed “${task.title}”. Type undo to get it back.`
      })
    case "undo":
      if (planner.removed === null) return "Nothing to undo."
      planner.undo()
      return "It is back."
    case "week":
    case "day":
      show(verb.toLowerCase() === "week" ? "week" : "day")
      return verb.toLowerCase() === "week" ? "Last week." : "Today."
    case "fast":
      planner.setFast(!planner.fast)
      return planner.fast ? "The clock runs at its own pace." : "A minute passes every second."
    case "help":
      return HELP
    default:
      return `“${verb}” is not a command. ${HELP}`
  }
}
