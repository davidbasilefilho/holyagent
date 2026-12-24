import { clockTime, parseTime } from "../../lib/format"
import {
  CATEGORIES,
  type CategoryId,
  clashWith,
  fits,
  MAX_MINUTES,
  snap,
  STEP,
  type Task,
} from "../../lib/model"
import type { Planner } from "../../lib/planner"

// The command line of the punch card. A phrase is a verb, then a task's name or part of it, and
// for some verbs a length, a time and a category in any order: "add Pay rent 15m at 14:00 #admin".

export interface Desk {
  readonly planner: Planner
  readonly show: (view: "day" | "week") => void
  readonly toNow: () => void
  readonly pick: (id: string) => void
}

export interface Reply {
  readonly ok: boolean
  readonly text: string
}

/** Every verb with an example, in the order the list on the page shows them. */
export const VERBS = [
  { verb: "add", example: "add Pay rent 15m at 18:00 #admin", needs: "words" },
  { verb: "place", example: "place dentist at 16:00", needs: "waiting" },
  { verb: "start", example: "start brief", needs: "open" },
  { verb: "pause", example: "pause", needs: null },
  { verb: "stop", example: "stop", needs: null },
  { verb: "done", example: "done brief", needs: "open" },
  { verb: "back", example: "back run", needs: "scheduled" },
  { verb: "remove", example: "remove plants", needs: "any" },
  { verb: "week", example: "week", needs: null },
  { verb: "day", example: "day", needs: null },
] as const

const LENGTH = /(?:^|\s)(?:(\d{1,2})h(?:(\d{1,2})m?)?|(\d{1,3})\s?m(?:in)?)(?=\s|$)/i
const TIME = /(?:^|\s)(?:at\s+|@)(\S+(?:\s?[ap]m)?)(?=\s|$)/i
const KIND = /(?:^|\s)#(\w+)/

const fail = (text: string): Reply => ({ ok: false, text })
const done = (text: string): Reply => ({ ok: true, text })

const match = (tasks: ReadonlyArray<Task>, words: string) => {
  const wanted = words.trim().toLowerCase()
  const exact = tasks.filter((task) => task.title.toLowerCase() === wanted)
  return exact.length > 0
    ? exact
    : tasks.filter((task) => task.title.toLowerCase().includes(wanted))
}

/** Reads the time in a phrase and checks that a task of a length can start there. */
const startIn = (planner: Planner, phrase: string, id: string | null, minutes: number) => {
  const typed = TIME.exec(phrase)
  if (typed === null) return { start: null }
  const at = parseTime(typed[1] ?? "")
  if (at === null) return { problem: `“${typed[1]}” is no time. Try 14:30.` }
  const start = snap(at)
  if (fits(planner.tasks, id, start, minutes)) return { start }
  const clash = clashWith(planner.tasks, id, start, minutes)
  return {
    problem:
      clash === undefined
        ? "The card runs from 06:00 to 24:00."
        : `${clash.title} holds that slot from ${clockTime(clash.start ?? 0)}.`,
  }
}

const add = ({ planner, pick }: Desk, words: string): Reply => {
  const length = LENGTH.exec(words)
  const typed =
    length === null
      ? 30
      : length[3] === undefined
        ? Number(length[1]) * 60 + Number(length[2] ?? 0)
        : Number(length[3])
  const minutes = Math.min(MAX_MINUTES, Math.max(STEP, snap(typed)))
  const kind = KIND.exec(words)?.[1]?.toLowerCase()
  const category = CATEGORIES.find(
    ({ id, name }) =>
      kind !== undefined && (id.startsWith(kind) || name.toLowerCase().startsWith(kind)),
  )
  if (kind !== undefined && category === undefined)
    return fail(`No category #${kind}. Use ${CATEGORIES.map(({ id }) => `#${id}`).join(" ")}.`)
  const title = words
    .replace(TIME, " ")
    .replace(LENGTH, " ")
    .replace(KIND, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (title === "") return fail("Name the task: add Pay rent 15m.")
  const { start, problem } = startIn(planner, words, null, minutes)
  if (problem !== undefined) return fail(problem)
  const id: CategoryId = category?.id ?? "deep"
  pick(planner.add({ title, minutes, category: id, start: start ?? null }))
  return done(
    start === null || start === undefined
      ? `Queued ${title}, ${minutes} min.`
      : `Punched ${title} at ${clockTime(start)}.`,
  )
}

/** Runs one phrase and says what came of it. */
export const runCommand = (phrase: string, desk: Desk): Reply => {
  const [, typed = "", words = ""] = /^\s*(\S*)\s*(.*?)\s*$/.exec(phrase) ?? []
  const verb = typed.toLowerCase()
  const { planner } = desk
  const { active, running, tasks } = planner

  if (verb === "") return fail("Type a command, such as start brief.")
  if (verb === "add") return add(desk, words)
  if (verb === "week" || verb === "day") {
    desk.show(verb)
    return done(verb === "week" ? "Showing the pile." : "Showing today’s card.")
  }
  if (verb === "now") {
    desk.toNow()
    return done("At the present slot.")
  }
  if (verb === "pause" || verb === "stop") {
    if (active === null) return fail("No timer is running.")
    if (verb === "stop") planner.stop()
    else if (running) planner.pause()
    else return fail("The timer is paused already.")
    return done(verb === "stop" ? `Stopped ${active.title}.` : `Paused ${active.title}.`)
  }
  if (!["place", "start", "resume", "done", "back", "remove"].includes(verb))
    return fail(
      `No command “${typed}”. Try ${VERBS.slice(0, 5)
        .map((known) => known.verb)
        .join(", ")}.`,
    )

  const name = words.replace(TIME, " ").trim()
  const isStart = verb === "start" || verb === "resume"
  if (isStart && name === "") {
    const task = active ?? planner.upNext
    if (task === null) return fail("Nothing is left to start.")
    planner.start(task.id)
    return done(`Started ${task.title}.`)
  }
  if (name === "") return fail(`Say which task: ${verb} brief.`)
  const found = match(tasks, name)
  const task = found.find((candidate) => !candidate.done) ?? found[0]
  if (task === undefined) return fail(`No task matches “${name}”.`)
  const open = found.filter((candidate) => !candidate.done)
  if (open.length > 1) {
    const first = open.slice(0, 2).map(({ title }) => title)
    const rest = open.length > 2 ? ` or ${open.length - 2} more` : ""
    return fail(`“${name}” is ${first.join(" or ")}${rest}.`)
  }

  if (verb === "place") {
    const { start, problem } = startIn(planner, words, task.id, task.minutes)
    if (problem !== undefined) return fail(problem)
    if (start === null || start === undefined) return fail(`Say when: place ${name} at 16:00.`)
    planner.schedule(task.id, start)
    desk.pick(task.id)
    return done(`Punched ${task.title} at ${clockTime(start)}.`)
  }
  if (isStart) {
    planner.start(task.id)
    desk.pick(task.id)
    return done(`Started ${task.title}.`)
  }
  if (verb === "done") {
    if (task.done) return fail(`${task.title} is done already.`)
    planner.toggleDone(task.id)
    return done(`${task.title} is done.`)
  }
  if (verb === "back") {
    if (task.start === null) return fail(`${task.title} is in the queue already.`)
    planner.unschedule(task.id)
    return done(`${task.title} is back in the queue.`)
  }
  planner.remove(task.id)
  return done(`Removed ${task.title}.`)
}

/** Whole phrases that go on from what is typed so far. */
export const suggest = (phrase: string, tasks: ReadonlyArray<Task>): ReadonlyArray<string> => {
  const [, typed = "", gap = "", words = ""] =
    /^\s*(\S*)(\s*)(.*)$/.exec(phrase.toLowerCase()) ?? []
  const known = VERBS.find(({ verb }) => verb === typed)
  if (known === undefined || gap === "")
    return typed === ""
      ? []
      : VERBS.filter(({ verb }) => verb.startsWith(typed) && verb !== typed).map(
          ({ verb, needs }) => (needs === null ? verb : `${verb} `),
        )
  const fitting = tasks.filter(
    ({ title, start, done: isDone }) =>
      title.toLowerCase().includes(words) &&
      title.toLowerCase() !== words.trim() &&
      (known.needs === "any" ||
        (known.needs === "open" && !isDone) ||
        (known.needs === "waiting" && start === null && !isDone) ||
        (known.needs === "scheduled" && start !== null)),
  )
  return fitting
    .slice(0, 6)
    .map(({ title }) => `${known.verb} ${title}${known.verb === "place" ? " at " : ""}`)
}
