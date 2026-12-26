import { CATEGORIES, CATEGORY_NAME, type Category, DAY_END, type Task } from "../../tide/data"
import { conflictAt, type Planner } from "../../tide/planner"
import { clock, duration, snap } from "../../tide/time"

/** The phrases the command line knows, each with an example that works as it stands. */
export const COMMANDS = [
  ["add", "add Pay the rent 30m at 15:00"],
  ["start", "start dentist"],
  ["stop", "stop"],
  ["done", "done interview"],
  ["move", "move survey to 17:00"],
  ["week", "week"],
] as const

export type View = "day" | "week"

const TIME = /\b(?:at|to)\s+(\d{1,2})(?::(\d{2}))?\s*$/i
const LENGTH = /\b(\d+(?:\.\d+)?)\s*(m|min|h)\b/i
const TAG = /#(\w+)/

/** Takes the first match of `pattern` out of `text` and gives both. */
const cut = (text: string, pattern: RegExp) => {
  const match = pattern.exec(text)
  return match === null
    ? { match, rest: text.trim() }
    : {
        match,
        rest: (text.slice(0, match.index) + text.slice(match.index + match[0].length)).trim(),
      }
}

const minuteOf = (match: RegExpExecArray | null) => {
  if (match === null) return null
  const minute = Number(match[1]) * 60 + Number(match[2] ?? 0)
  return minute < DAY_END ? minute : null
}

const categoryOf = (tag: string | undefined): Category =>
  CATEGORIES.find(
    (category) =>
      tag !== undefined &&
      (category === tag.toLowerCase() ||
        CATEGORY_NAME[category].toLowerCase().startsWith(tag.toLowerCase())),
  ) ?? "admin"

const add = (planner: Planner, text: string) => {
  const tag = cut(text, TAG)
  const time = cut(tag.rest, TIME)
  const length = cut(time.rest, LENGTH)
  const title = length.rest.replaceAll(/\s+/g, " ")
  if (title === "") return "Name the task: add Pay the rent 30m at 15:00"
  const amount = Number(length.match?.[1] ?? 30) * (/^h/i.test(length.match?.[2] ?? "m") ? 60 : 1)
  const minutes = Math.min(240, Math.max(15, Math.round(amount / 15) * 15))
  const at = minuteOf(time.match)
  const start = at === null ? null : snap(at, minutes)
  const conflict = start === null ? null : conflictAt(planner.tasks, start, minutes)
  if (start !== null && conflict !== null)
    return `${clock(start)} overlaps “${conflict.title}”. Nothing was added.`
  const name = `${title.charAt(0).toUpperCase()}${title.slice(1)}`
  // The line below the prompt says what happened, so no notice repeats it.
  planner.save(
    { title: name, category: categoryOf(tag.match?.[1]), minutes, start },
    { quiet: true },
  )
  return `Added “${name}”, ${duration(minutes)}, ${start === null ? "in the queue" : `at ${clock(start)}`}.`
}

const find = (tasks: ReadonlyArray<Task>, text: string) => {
  const words = text.toLowerCase().split(/\s+/)
  const hits = tasks.filter((task) =>
    words.every((word) => task.title.toLowerCase().includes(word)),
  )
  return hits.find((task) => !task.done) ?? hits[0]
}

/** Runs one typed phrase and says what came of it. */
export const runCommand = (planner: Planner, line: string, show: (view: View) => void): string => {
  const [verb = "", ...others] = line.trim().split(/\s+/)
  const rest = others.join(" ")
  const command = verb.toLowerCase()

  if (command === "") return "Type a command, or press one from the list."
  if (command === "add") return add(planner, rest)
  if (command === "week" || command === "day") {
    show(command)
    return command === "week" ? "Showing the past week." : "Showing today."
  }
  if (command === "pause" || command === "stop") {
    if (planner.focusTask === null) return "No task is running."
    if (command === "pause") planner.pause()
    else planner.stop()
    return `${command === "pause" ? "Paused" : "Stopped"} “${planner.focusTask.title}”.`
  }

  const known = ["start", "done", "move", "queue", "edit", "remove"]
  if (!known.includes(command))
    return `“${verb}” is not a command. Try add, start, pause, stop, done, move, queue, edit, remove, week or day.`

  const time = command === "move" ? cut(rest, TIME) : { match: null, rest }
  const task = time.rest === "" ? planner.selected : find(planner.tasks, time.rest)
  if (task === undefined) return `No task matches “${time.rest}”.`
  if (task === null) return `Say which task: ${command} interview`

  if (command === "move") {
    const at = minuteOf(time.match)
    if (at === null) return `Say when: move ${task.title.toLowerCase()} to 15:00`
    return planner.schedule(task.id, at)
      ? `Moved “${task.title}” to ${clock(snap(at, task.minutes))}.`
      : `“${task.title}” stays where it was.`
  }
  if (command === "start") {
    planner.start(task.id)
    return `Started “${task.title}”.`
  }
  if (command === "done") {
    if (!task.done) planner.toggleDone(task.id)
    return `“${task.title}” is done.`
  }
  if (command === "queue") {
    planner.unschedule(task.id)
    return `“${task.title}” is in the queue.`
  }
  if (command === "edit") {
    planner.openEditor(task)
    return `Editing “${task.title}”.`
  }
  planner.remove(task.id)
  return `Removed “${task.title}”.`
}
