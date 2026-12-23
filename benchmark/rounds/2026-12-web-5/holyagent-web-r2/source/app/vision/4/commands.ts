import { CATEGORY_IDS, CATEGORY_NAMES, DAY_END, DAY_START, SLOT, type Task } from "../../lib/data"
import { clock } from "../../lib/format"
import { conflictAt, type Draft } from "../../lib/planner"

/** What a typed phrase asks for. */
export type Command =
  | { readonly type: "add"; readonly draft: Draft }
  | { readonly type: "move"; readonly id: string; readonly start: number }
  | { readonly type: "start" | "done" | "queue" | "remove"; readonly id: string }
  | { readonly type: "pause" | "stop" | "undo" | "day" | "week" | "fast" | "slow" | "help" }
  | { readonly type: "error"; readonly text: string }

const error = (text: string): Command => ({ type: "error", text })

/** `15`, `15:30` or `1530` as a minute of the day, on a quarter. */
const minuteOf = (text: string) => {
  const match = /^(\d{1,2})(?::?(\d{2}))?$/.exec(text)
  if (match === null) return null
  const minutes = Number(match[1]) * 60 + Number(match[2] ?? 0)
  return Math.round(minutes / SLOT) * SLOT
}

const LENGTH =
  /(?:^|\s)(?:(\d+)\s?h(?:ours?|rs?)?\s?(\d+)?m?(?:in)?|(\d+)\s?m(?:in(?:utes?)?)?)(?=\s|$)/gi

/** Takes the first length out of a phrase: `30m`, `1h`, `1h30` or `1h 30m`. */
const takeLength = (text: string) => {
  for (const match of text.matchAll(LENGTH)) {
    const minutes = Number(match[1] ?? 0) * 60 + Number(match[2] ?? match[3] ?? 0)
    if (minutes > 0)
      return {
        minutes: Math.max(SLOT, Math.min(240, Math.round(minutes / SLOT) * SLOT)),
        rest: text.replace(match[0], " "),
      }
  }
  return { minutes: 30, rest: text }
}

/** Why a task cannot stand at `start`, or null when it can. */
const refusal = (
  tasks: ReadonlyArray<Task>,
  id: string | null,
  start: number,
  duration: number,
) => {
  if (start < DAY_START || start + duration > DAY_END)
    return `The card runs from ${clock(DAY_START)} to ${clock(DAY_END)}.`
  const conflict = conflictAt(tasks, id, start, duration)
  return conflict === undefined || conflict.start === null
    ? null
    : `No room at ${clock(start)}: “${conflict.title}” has ${clock(conflict.start)} to ${clock(conflict.start + conflict.duration)}.`
}

const add = (tasks: ReadonlyArray<Task>, phrase: string): Command => {
  const at = /\sat\s+(\S+)/i.exec(phrase)
  const start = at?.[1] === undefined ? null : minuteOf(at[1])
  if (at !== null && start === null) return error(`“${at[1]}” is no time. Try 15:00.`)
  const tag = /\s#(\w+)/.exec(phrase)?.[1]?.toLowerCase()
  const category = CATEGORY_IDS.find((id) => tag !== undefined && id.startsWith(tag))
  if (tag !== undefined && category === undefined)
    return error(
      `No category “${tag}”. Use ${CATEGORY_IDS.map((id) => `#${CATEGORY_NAMES[id].toLowerCase()}`).join(", ")}.`,
    )
  const { minutes, rest } = takeLength(phrase.replace(at?.[0] ?? "", " ").replace(/\s#\w+/, " "))
  const words = rest.replaceAll(/["“”]/g, "").replaceAll(/\s+/g, " ").trim()
  if (words === "") return error("Name the task: add call mum 30m at 15:00.")
  const refused = start === null ? null : refusal(tasks, null, start, minutes)
  if (refused !== null) return error(refused)
  return {
    type: "add",
    draft: {
      title: words.charAt(0).toUpperCase() + words.slice(1),
      category: category ?? "admin",
      duration: minutes,
      start,
    },
  }
}

/** The task a few typed letters mean: an open one first, then any. */
const match = (tasks: ReadonlyArray<Task>, words: string, fallback: string | null) => {
  const wanted = words.toLowerCase().trim()
  if (wanted === "") return tasks.find(({ id }) => id === fallback)
  const matches = tasks.filter(({ title }) => title.toLowerCase().includes(wanted))
  return matches.find(({ done }) => !done) ?? matches[0]
}

/** Reads a phrase; a command that names no task means the selected one. */
export const readCommand = (
  phrase: string,
  tasks: ReadonlyArray<Task>,
  selected: string | null,
): Command => {
  const [, verb = "", rest = ""] = /^\s*(\S+)([\s\S]*)$/.exec(phrase) ?? []
  const word = verb.toLowerCase()
  switch (word) {
    case "":
      return error("Type a command, or help for the list.")
    case "add":
      return add(tasks, rest)
    case "pause":
    case "stop":
    case "undo":
    case "day":
    case "week":
    case "fast":
    case "slow":
    case "help":
      return { type: word }
    case "start":
    case "done":
    case "queue":
    case "remove": {
      const task = match(tasks, rest, selected)
      return task === undefined
        ? error(`No task matches “${rest.trim()}”.`)
        : { type: word, id: task.id }
    }
    case "move": {
      const [, name = "", time = ""] = /^(.*?)\s(?:to\s+|at\s+)?(\S+)\s*$/.exec(rest) ?? []
      const start = minuteOf(time)
      if (start === null) return error("Say where to: move swim to 18:00.")
      const task = match(tasks, name, selected)
      if (task === undefined) return error(`No task matches “${name.trim()}”.`)
      const refused = refusal(tasks, task.id, start, task.duration)
      return refused === null ? { type: "move", id: task.id, start } : error(refused)
    }
    default:
      return error(`“${verb}” is no command. Type help for the list.`)
  }
}
