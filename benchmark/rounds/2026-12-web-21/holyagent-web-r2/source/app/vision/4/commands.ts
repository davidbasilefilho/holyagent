import { CATEGORIES, type Task } from "../../planner/data"
import type { TaskDraft } from "../../planner/state"
import { formatTime, QUARTER } from "../../planner/time"

/** What a typed phrase asks for, or what is missing from it. */
export type Command =
  | { readonly verb: "add"; readonly draft: TaskDraft }
  | {
      readonly verb: "start" | "done" | "remove" | "edit" | "queue"
      readonly task: Task
    }
  | { readonly verb: "place"; readonly task: Task; readonly start: number }
  | { readonly verb: "pause" | "stop" | "undo" | "week" | "day" }
  | { readonly verb: "unclear"; readonly say: string }

/** The commands as they are listed beside the card. `fill` is what the line starts with. */
export const COMMANDS = [
  { fill: "add ", sample: "add Call mum 30m 15:00" },
  { fill: "start ", sample: "start slides" },
  { fill: "place ", sample: "place bill 19:30" },
  { fill: "done ", sample: "done slides" },
  { fill: "queue ", sample: "queue plants" },
  { fill: "stop", sample: "pause / stop / undo" },
] as const

const ON_TASK = ["start", "done", "place", "edit", "queue", "remove"] as const
const ALONE = ["pause", "stop", "undo", "week", "day"] as const

const isOneOf = <Name extends string>(names: ReadonlyArray<Name>, word: string): word is Name =>
  names.some((name) => name === word)

const matches = (tasks: ReadonlyArray<Task>, words: string) => {
  const wanted = words.toLowerCase()
  const open = tasks.toSorted((a, b) => Number(a.done) - Number(b.done))
  return [
    ...open.filter(({ title }) => title.toLowerCase().startsWith(wanted)),
    ...open.filter(({ title }) => title.toLowerCase().includes(wanted, 1)),
  ].filter((task, index, all) => all.indexOf(task) === index)
}

const TIME = /(?:^|\s)(?:at\s+|@)?(\d{1,2}):(\d{2})(?=\s|$)/i
const LENGTH = /(?:^|\s)(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?(?=\s|$)/gi
const KIND = /(?:^|\s)#(\w+)/

const roundTo = (minutes: number) => Math.round(minutes / QUARTER) * QUARTER

/** Takes the time out of a phrase and gives it as a minute of the day, with what is left. */
const takeTime = (phrase: string) => {
  const found = TIME.exec(phrase)
  if (found === null) return { rest: phrase, start: null }
  const minute = roundTo(Number(found[1]) * 60 + Number(found[2]))
  return { rest: phrase.replace(found[0], " "), start: minute }
}

const readAdd = (phrase: string): Command => {
  const { rest, start } = takeTime(phrase)
  const kindWord = KIND.exec(rest)?.[1]?.toLowerCase()
  const kind = CATEGORIES.find(
    ({ id, label }) =>
      kindWord !== undefined && (id === kindWord || label.toLowerCase().startsWith(kindWord)),
  )
  const plain = rest.replace(KIND, " ")
  const length = [...plain.matchAll(LENGTH)].find(([all]) => all.trim() !== "")
  const minutes = length === undefined ? 30 : Number(length[1] ?? 0) * 60 + Number(length[2] ?? 0)
  const title = (length === undefined ? plain : plain.replace(length[0], " "))
    .replace(/\s+/g, " ")
    .trim()
  if (title === "") return { verb: "unclear", say: "Add what? Try: add Call mum 30m 15:00" }
  return {
    verb: "add",
    draft: {
      title: title.charAt(0).toUpperCase() + title.slice(1),
      category: kind?.id ?? "admin",
      duration: Math.min(240, Math.max(QUARTER, roundTo(minutes))),
      start,
    },
  }
}

export const readCommand = (line: string, tasks: ReadonlyArray<Task>): Command => {
  const [, word = "", rest = ""] = /^\s*(\S*)\s*(.*?)\s*$/.exec(line) ?? []
  const verb = word.toLowerCase()
  if (verb === "add") return readAdd(rest)
  if (isOneOf(ALONE, verb)) return { verb }
  if (!isOneOf(ON_TASK, verb))
    return {
      verb: "unclear",
      say: verb === "" ? "Type a command first" : `No command “${word}”. Try add`,
    }
  const { rest: name, start } = verb === "place" ? takeTime(rest) : { rest, start: null }
  if (name.trim() === "")
    return { verb: "unclear", say: `${word} which task? Type part of its name` }
  const task = matches(tasks, name.trim())[0]
  if (task === undefined) return { verb: "unclear", say: `No task matches “${name.trim()}”` }
  if (verb !== "place") return { verb, task }
  return start === null
    ? { verb: "unclear", say: `Place ${task.title} when? Add a time such as 15:30` }
    : { verb, task, start }
}

/** Whole phrases to offer for what is typed so far. */
export const suggest = (
  line: string,
  tasks: ReadonlyArray<Task>,
  freeAt: (task: Task) => number | undefined,
): ReadonlyArray<string> => {
  const [, word = "", gap = "", rest = ""] = /^\s*(\S*)(\s*)(.*?)\s*$/.exec(line) ?? []
  const verb = word.toLowerCase()
  if (gap === "")
    return [...ON_TASK, "add", ...ALONE]
      .filter((name) => name.startsWith(verb))
      .toSorted()
      .map((name) => (isOneOf(ALONE, name) ? name : `${name} `))
  if (!isOneOf(ON_TASK, verb)) return []
  const fitting = matches(tasks, takeTime(rest).rest.trim()).filter((task) =>
    verb === "start" || verb === "done" || verb === "place"
      ? !task.done
      : verb !== "queue" || task.start !== null,
  )
  return fitting.slice(0, 6).flatMap((task) => {
    const name = task.title.replace(/,.*/, "")
    if (verb !== "place") return [`${verb} ${name}`]
    const at = freeAt(task)
    return at === undefined ? [] : [`place ${name} ${formatTime(at)}`]
  })
}
