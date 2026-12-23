import { CATEGORIES, type CategoryId, type Task } from "../../../lib/tide/data"
import type { PlannerAction } from "../../../lib/tide/planner"
import { whyNot } from "../../../lib/tide/planner"
import { clamp, SLOT } from "../../../lib/tide/time"

/** What a typed phrase does: changes the planner, moves the view, or says what was wrong with it. */
export type Outcome =
  | { readonly do: "act"; readonly actions: ReadonlyArray<PlannerAction> }
  | { readonly do: "view"; readonly view: "day" | "week" }
  | { readonly do: "edit"; readonly id: string }

export const EXAMPLES: ReadonlyArray<{ readonly text: string; readonly what: string }> = [
  { text: "add call bank 30m @16:00", what: "New task on the card" },
  { text: "start swim", what: "Focus on a task" },
  { text: "stop", what: "Stop the timer" },
  { text: "move swim 19:00", what: "Punch it elsewhere" },
  { text: "done call", what: "Mark it done" },
  { text: "fast", what: "A minute each second, or back" },
  { text: "week", what: "See the pile of cards" },
]

const error = (text: string): Outcome => ({
  do: "act",
  actions: [{ type: "say", text, tone: "error" }],
})

const act = (...actions: ReadonlyArray<PlannerAction>): Outcome => ({ do: "act", actions })

const TIME = /^@?(\d{1,2}):(\d{2})$/
const LENGTH = /^(?:(\d+)h)?(?:(\d+)(?:m|min)?)?$/

const readTime = (word: string) => {
  const match = TIME.exec(word)
  return match === null
    ? null
    : Math.round((Number(match[1]) * 60 + Number(match[2])) / SLOT) * SLOT
}

/** `45m`, `1h` or `1h30`; a bare number stays part of the task's name. */
const readLength = (word: string) => {
  const match = /[hm]/.test(word) ? LENGTH.exec(word) : null
  if (match === null) return null
  const minutes = Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0)
  return minutes === 0 ? null : clamp(Math.round(minutes / SLOT) * SLOT, SLOT, 240)
}

const readCategory = (word: string): CategoryId | null => {
  if (!word.startsWith("#") || word.length < 2) return null
  const name = word.slice(1).toLowerCase()
  return (
    CATEGORIES.find(
      (category) => category.name.toLowerCase().startsWith(name) || category.id === name,
    )?.id ?? null
  )
}

const add = (words: ReadonlyArray<string>, tasks: ReadonlyArray<Task>): Outcome => {
  const draft = { category: "make" as CategoryId, minutes: 30, start: null as number | null }
  const title: Array<string> = []
  for (const word of words) {
    const time = readTime(word)
    const length = readLength(word)
    if (word.startsWith("#")) {
      const category = readCategory(word)
      if (category === null)
        return error(
          `No category ${word}. Try ${CATEGORIES.map((entry) => `#${entry.name.toLowerCase()}`).join(" ")}.`,
        )
      draft.category = category
    } else if (time !== null) draft.start = time
    else if (length !== null) draft.minutes = length
    else title.push(word)
  }
  const name = title.join(" ")
  if (name === "") return error("Name the task: add call the bank 30m")
  const reason = draft.start === null ? null : whyNot(tasks, null, draft.start, draft.minutes)
  if (reason !== null) return error(reason)
  return act({
    type: "add",
    draft: { ...draft, title: name.charAt(0).toUpperCase() + name.slice(1) },
  })
}

/** Reads a phrase against the tasks there are; a task is named by any part of its title. */
export const readCommand = (
  phrase: string,
  tasks: ReadonlyArray<Task>,
  selectedId: string | null,
): Outcome => {
  const [verb = "", ...words] = phrase.trim().split(/\s+/)
  const lower = verb.toLowerCase()
  const last = words[words.length - 1]
  const time = lower === "move" && last !== undefined ? readTime(last) : null
  const name = (time === null ? words : words.slice(0, -1)).join(" ").toLowerCase()
  const named = tasks.filter((task) => task.title.toLowerCase().includes(name))
  const task =
    name === ""
      ? tasks.find((entry) => entry.id === selectedId)
      : (named.find((entry) => !entry.done) ?? named[0])
  const onTask = (run: (found: Task) => Outcome) =>
    task === undefined
      ? error(name === "" ? `Name a task: ${lower} swim` : `No task called “${name}”.`)
      : run(task)

  switch (lower) {
    case "add":
      return add(words, tasks)
    case "start":
    case "resume":
      return onTask(({ id }) => act({ type: "start", id }))
    case "pause":
      return act({ type: "pause" })
    case "stop":
      return act({ type: "stop" })
    case "done":
      return onTask(({ id }) => act({ type: "toggleDone", id }))
    case "queue":
      return onTask(({ id }) => act({ type: "unschedule", id }))
    case "remove":
      return onTask(({ id }) => act({ type: "remove", id }))
    case "edit":
      return onTask(({ id }) => ({ do: "edit", id }))
    case "move":
      return onTask(({ id }) =>
        time === null
          ? act({ type: "beginPlacing", id })
          : act({ type: "schedule", id, start: time }),
      )
    case "undo":
      return act({ type: "undo" })
    case "fast":
      return act({ type: "speed", speed: 60 })
    case "slow":
      return act({ type: "speed", speed: 1 })
    case "day":
    case "week":
      return { do: "view", view: lower }
    default:
      return error(`Unknown command “${verb}”. Try add, start, pause, stop, done, move or week.`)
  }
}
