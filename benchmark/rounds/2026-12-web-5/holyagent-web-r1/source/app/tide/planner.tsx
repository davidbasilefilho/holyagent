"use client"

import { Toast } from "@base-ui/react/toast"
import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCalendarPlus,
  IconCheck,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconTrash,
  type TablerIcon,
} from "@tabler/icons-react"
import {
  createContext,
  type ReactNode,
  use,
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
} from "react"

import {
  type Category,
  DAY_END,
  DAY_START,
  exampleDay,
  exampleWeek,
  type PastDay,
  type Session,
  STEP,
  type Task,
} from "./data"
import { launchFrom } from "./flight"
import { clock, duration, snap, span } from "./time"

/** What a vision calls the two places a task can be, used in every message. */
export interface Vocabulary {
  /** Where waiting tasks are, with its article: "the inbox". */
  readonly waiting: string
  /** Where scheduled tasks are: "the timeline". */
  readonly day: string
  /** The verb for scheduling: "Schedule". */
  readonly place: string
}

export interface Draft {
  readonly title: string
  readonly category: Category
  readonly minutes: number
  readonly start: number | null
}

interface Focus {
  readonly taskId: string
  readonly running: boolean
}

interface Placing {
  readonly taskId: string
  readonly start: number
}

interface State {
  readonly tasks: ReadonlyArray<Task>
  readonly sessions: ReadonlyArray<Session>
  readonly focus: Focus | null
  readonly selected: string | null
  readonly placing: Placing | null
}

/** Which task the editor is open on. It keeps its subject while it closes, so nothing blinks. */
interface Editor {
  readonly open: boolean
  readonly task: Task | null
  readonly turn: number
}

/** The task a slot of `minutes` at `start` would overlap, if there is one. */
export const conflictAt = (
  tasks: ReadonlyArray<Task>,
  start: number,
  minutes: number,
  except?: string,
) =>
  tasks.find(
    (task) =>
      task.id !== except &&
      task.start !== null &&
      start < task.start + task.minutes &&
      task.start < start + minutes,
  ) ?? null

/** The first free slot of `minutes` from `after` on, else the first of the day, else null. */
const freeSlot = (tasks: ReadonlyArray<Task>, minutes: number, after: number, except?: string) => {
  const first = Math.max(DAY_START, Math.ceil(after / STEP) * STEP)
  for (const from of [first, DAY_START])
    for (let start = from; start + minutes <= DAY_END; start += STEP)
      if (conflictAt(tasks, start, minutes, except) === null) return start
  return null
}

const closeSessions = (sessions: ReadonlyArray<Session>, now: number) =>
  sessions.map((session) =>
    session.to === null ? { ...session, to: Math.max(session.from, now) } : session,
  )

/** Moves the keyboard focus to a task's control once the change that moved it has rendered. */
const refocus = (id: string) => {
  requestAnimationFrame(() => {
    for (const element of document.querySelectorAll<HTMLElement>(`[data-task="${id}"]`))
      if (element.offsetParent !== null) return element.focus({ preventScroll: false })
  })
}

let counter = 0

interface Clock {
  readonly base: number
  readonly since: number
  readonly speed: number
}

/**
 * The present minute of the day, on whole seconds: the page then renders once a second, and a focus
 * session begins on the same beat the timer counts by.
 */
const readClock = ({ base, since, speed }: Clock) => {
  const minute = Math.min(DAY_END - 0.01, base + ((Date.now() - since) / 60_000) * speed)
  return Math.floor(minute * 60) / 60
}

/**
 * The day starts at the visitor's own time. Early and late in the day there would be nothing left
 * to plan, so then the example day stands at 10:40 and runs on from there. `?at=14:05` sets the
 * time and `?speed=60` makes a second pass as a minute, to try the timer without waiting for it.
 */
const startClock = (): Clock => {
  const query = new URLSearchParams(window.location.search)
  const at = /^(\d{1,2}):(\d{2})$/.exec(query.get("at") ?? "")
  const date = new Date()
  const real = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
  const waking = real >= 7.5 * 60 && real < 20.5 * 60
  const speed = Number(query.get("speed"))
  return {
    base: at === null ? (waking ? real : 10 * 60 + 40) : Number(at[1]) * 60 + Number(at[2]),
    since: Date.now(),
    speed: speed > 0 ? Math.min(speed, 600) : 1,
  }
}

const usePlannerState = (words: Vocabulary) => {
  const toasts = Toast.useToastManager()
  const [ticker] = useState(startClock)
  const [now, setNow] = useState(ticker.base)
  const [today] = useState(() => new Date())
  const [week] = useState<ReadonlyArray<PastDay>>(() => exampleWeek(today))
  const [message, setMessage] = useState("")
  const [editor, setEditor] = useState<Editor>({ open: false, task: null, turn: 0 })
  const [state, setState] = useState<State>(() => {
    const { tasks, sessions } = exampleDay(ticker.base)
    const next = tasks.find((task) => task.start !== null && !task.done)
    return { tasks, sessions, focus: null, selected: next?.id ?? null, placing: null }
  })

  useEffect(() => {
    const timer = setInterval(() => setNow(readClock(ticker)), 200)
    return () => clearInterval(timer)
  }, [ticker])

  const { tasks, sessions, focus, placing } = state
  const byId = (id: string | null | undefined) => tasks.find((task) => task.id === id) ?? null
  const scheduled = tasks
    .filter((task) => task.start !== null)
    .toSorted((a, b) => (a.start ?? 0) - (b.start ?? 0))
  const waiting = tasks.filter((task) => task.start === null)
  const focusedOn = (id: string) =>
    sessions.reduce(
      (total, session) =>
        session.taskId === id
          ? total + Math.max(0, (session.to ?? Math.max(session.from, now)) - session.from)
          : total,
      0,
    )

  const selected = byId(state.selected)
  const focusTask = byId(focus?.taskId)
  /** The task the timer is about: the one in focus, else the selected one, else what comes next. */
  const subject = focusTask ?? selected ?? scheduled.find((task) => !task.done) ?? null
  const left = subject === null ? 0 : subject.minutes - focusedOn(subject.id)
  const running = focus?.running ?? false

  const announce = (text: string) => setMessage(text)
  const notify = (title: string, undo?: () => void) => {
    const id = toasts.add({
      title,
      timeout: undo === undefined ? 4000 : 7000,
      ...(undo === undefined
        ? {}
        : {
            actionProps: {
              children: "Undo",
              onClick: () => {
                undo()
                toasts.close(id)
              },
            },
          }),
    })
  }

  const timeUp = useEffectEvent(() => {
    if (subject !== null) notify(`Time is up for “${subject.title}”. The timer keeps counting.`)
  })
  const isUp = running && left <= 0
  useEffect(() => {
    if (isUp) timeUp()
  }, [isUp])

  const update = (id: string, change: Partial<Task>, rest: Partial<State> = {}) =>
    setState((current) => ({
      ...current,
      ...rest,
      tasks: current.tasks.map((task) => (task.id === id ? { ...task, ...change } : task)),
    }))

  const select = (id: string | null) => setState((current) => ({ ...current, selected: id }))

  /** Puts a task on the day. Where it would overlap another it stays put and says why. */
  const schedule = (id: string, at: number, from?: DOMRect) => {
    const task = byId(id)
    if (task === null) return false
    const start = snap(at, task.minutes)
    const conflict = conflictAt(tasks, start, task.minutes, id)
    if (conflict !== null) {
      notify(`${clock(start)} overlaps “${conflict.title}”, so “${task.title}” stays where it was.`)
      return false
    }
    launchFrom(id, from)
    update(id, { start }, { selected: id, placing: null })
    announce(`${task.title} is on ${words.day}, ${span(start, task.minutes)}.`)
    return true
  }

  const unschedule = (id: string, from?: DOMRect) => {
    const task = byId(id)
    if (task === null || task.start === null) return
    launchFrom(id, from)
    update(id, { start: null, done: false })
    announce(`${task.title} is back in ${words.waiting}.`)
  }

  const start = (id: string) => {
    const task = byId(id)
    if (task === null) return
    const at = readClock(ticker)
    const slot = snap(Math.floor(at / STEP) * STEP, task.minutes)
    const covers = task.start !== null && task.start <= at && at < task.start + task.minutes
    // A task started away from its slot moves to the present when there is room and nothing has
    // been focused yet, so the timer and the timeline show the same thing.
    const moves =
      !covers && focusedOn(id) === 0 && conflictAt(tasks, slot, task.minutes, id) === null
    if (moves) launchFrom(id)
    setState((current) => ({
      ...current,
      selected: id,
      placing: null,
      focus: { taskId: id, running: true },
      tasks: current.tasks.map((other) =>
        other.id === id ? { ...other, done: false, start: moves ? slot : other.start } : other,
      ),
      sessions: [...closeSessions(current.sessions, at), { taskId: id, from: at, to: null }],
    }))
    announce(
      `Focus started on ${task.title}, ${duration(Math.max(0, task.minutes - focusedOn(id)))} left.${
        moves ? ` It now sits at ${clock(slot)} on ${words.day}.` : ""
      }`,
    )
  }

  const pause = () => {
    const at = readClock(ticker)
    setState((current) => ({
      ...current,
      focus: current.focus === null ? null : { ...current.focus, running: false },
      sessions: closeSessions(current.sessions, at),
    }))
    if (subject !== null) announce(`Paused with ${duration(Math.max(0, left))} left.`)
  }

  const stop = () => {
    const at = readClock(ticker)
    setState((current) => ({
      ...current,
      focus: null,
      sessions: closeSessions(current.sessions, at),
    }))
    if (focusTask !== null)
      notify(`Stopped. ${duration(focusedOn(focusTask.id))} focused on “${focusTask.title}”.`)
  }

  const toggleDone = (id: string) => {
    const task = byId(id)
    if (task === null) return
    const at = readClock(ticker)
    const ends = !task.done && focus?.taskId === id
    setState((current) => ({
      ...current,
      focus: ends ? null : current.focus,
      sessions: ends ? closeSessions(current.sessions, at) : current.sessions,
      tasks: current.tasks.map((other) =>
        other.id === id ? { ...other, done: !task.done } : other,
      ),
    }))
    announce(task.done ? `${task.title} is open again.` : `${task.title} is done.`)
  }

  const remove = (id: string) => {
    const task = byId(id)
    if (task === null) return
    const before = state
    const at = readClock(ticker)
    const ends = focus?.taskId === id
    const index = tasks.indexOf(task)
    setState((current) => ({
      ...current,
      tasks: current.tasks.filter((other) => other.id !== id),
      sessions: ends ? closeSessions(current.sessions, at) : current.sessions,
      focus: ends ? null : current.focus,
      selected: current.selected === id ? null : current.selected,
      placing: null,
    }))
    notify(`Removed “${task.title}”.`, () => {
      setState((current) => {
        const clash =
          task.start !== null && conflictAt(current.tasks, task.start, task.minutes) !== null
        const restored = { ...task, start: clash ? null : task.start }
        return { ...current, tasks: current.tasks.toSpliced(index, 0, restored), selected: id }
      })
      if (before.selected === id) refocus(id)
    })
  }

  /** Adds the task of a draft, or saves the draft over an existing one. */
  const save = (
    draft: Draft,
    { id, quiet = false }: { readonly id?: string | undefined; readonly quiet?: boolean } = {},
  ) => {
    if (id === undefined) {
      counter += 1
      const task: Task = { ...draft, id: `new-${counter}`, done: false }
      setState((current) => ({
        ...current,
        tasks: [...current.tasks, task],
        selected: task.id,
      }))
      if (!quiet)
        notify(
          task.start === null
            ? `Added “${task.title}” to ${words.waiting}.`
            : `Added “${task.title}” at ${clock(task.start)}.`,
        )
      return
    }
    if (byId(id)?.start !== draft.start) launchFrom(id)
    update(id, draft)
    announce(`Saved ${draft.title}.`)
  }

  const describe = (task: Task, at: number) => {
    const conflict = conflictAt(tasks, at, task.minutes, task.id)
    return `${span(at, task.minutes)}, ${conflict === null ? "free" : `overlaps ${conflict.title}`}`
  }

  const placeAt = (at: number) => {
    const task = byId(placing?.taskId)
    if (task === null) return
    const slot = snap(at, task.minutes)
    setState((current) => ({ ...current, placing: { taskId: task.id, start: slot } }))
    announce(describe(task, slot))
  }

  /** Starts placing a task step by step, the way to schedule it without dragging. */
  const beginPlacing = (id: string) => {
    const task = byId(id)
    if (task === null) return
    const slot = task.start ?? freeSlot(tasks, task.minutes, now, id)
    if (slot === null) {
      notify(`There is no free slot of ${duration(task.minutes)} left today.`)
      return
    }
    setState((current) => ({ ...current, selected: id, placing: { taskId: id, start: slot } }))
    announce(`Placing ${task.title}: ${describe(task, slot)}. Use the arrow keys to move it.`)
  }

  const confirmPlacing = () => {
    if (placing !== null && schedule(placing.taskId, placing.start)) refocus(placing.taskId)
  }

  const cancelPlacing = () => {
    if (placing === null) return
    setState((current) => ({ ...current, placing: null }))
    announce("Placing cancelled.")
    refocus(placing.taskId)
  }

  const placingTask = byId(placing?.taskId)

  return {
    words,
    today,
    week,
    now,
    tasks,
    sessions,
    scheduled,
    waiting,
    selected,
    subject,
    focusTask,
    running,
    left,
    message,
    editor,
    placing:
      placing === null || placingTask === null
        ? null
        : {
            task: placingTask,
            start: placing.start,
            conflict: conflictAt(tasks, placing.start, placingTask.minutes, placingTask.id),
          },
    totals: {
      planned: scheduled.reduce((total, task) => total + task.minutes, 0),
      // Counted per task and capped at its plan, so the share of the plan never passes the whole.
      focused: scheduled.reduce(
        (total, task) => total + Math.min(task.minutes, focusedOn(task.id)),
        0,
      ),
      done: scheduled.filter((task) => task.done).length,
      tasks: scheduled.length,
    },
    focusedOn,
    announce,
    notify,
    select,
    schedule,
    unschedule,
    start,
    pause,
    stop,
    toggleDone,
    remove,
    save,
    beginPlacing,
    placeAt,
    confirmPlacing,
    cancelPlacing,
    openEditor: (task: Task | null) =>
      setEditor((current) => ({ open: true, task, turn: current.turn + 1 })),
    closeEditor: () => setEditor((current) => ({ ...current, open: false })),
  }
}

export type Planner = ReturnType<typeof usePlannerState>

const PlannerContext = createContext<Planner | null>(null)

/** The day's state and everything that can be done to it. */
export const usePlanner = () => {
  const planner = use(PlannerContext)
  if (planner === null) throw new Error("usePlanner needs a PlannerProvider above it")
  return planner
}

function PlannerState({
  words,
  children,
}: {
  readonly words: Vocabulary
  readonly children: ReactNode
}) {
  const planner = usePlannerState(words)
  return (
    <PlannerContext value={planner}>
      {children}
      <output className="sr-only" aria-live="polite">
        {planner.message}
      </output>
    </PlannerContext>
  )
}

const never = () => () => undefined

/**
 * Holds the planner. The day depends on the visitor's clock, which the exported page cannot know,
 * so the content renders in the browser and `fallback` stands in the file until then.
 */
export function PlannerProvider({
  words,
  fallback,
  children,
}: {
  readonly words: Vocabulary
  readonly fallback: ReactNode
  readonly children: ReactNode
}) {
  const ready = useSyncExternalStore(
    never,
    () => true,
    () => false,
  )
  if (!ready) return fallback
  return (
    <Toast.Provider limit={2}>
      <PlannerState words={words}>{children}</PlannerState>
    </Toast.Provider>
  )
}

export interface TaskAction {
  readonly key: "done" | "focus" | "place" | "back" | "edit" | "remove"
  readonly label: string
  readonly icon: TablerIcon
  readonly run: () => void
}

/** Everything that can be done to a task, in the order the visions show it. */
export const actionsFor = (planner: Planner, task: Task): ReadonlyArray<TaskAction> => {
  const inFocus = planner.running && planner.focusTask?.id === task.id
  return [
    {
      key: "done",
      label: task.done ? "Not done" : "Done",
      icon: IconCheck,
      run: () => planner.toggleDone(task.id),
    },
    {
      key: "focus",
      label: inFocus ? "Pause focus" : "Start focus",
      icon: inFocus ? IconPlayerPause : IconPlayerPlay,
      run: () => (inFocus ? planner.pause() : planner.start(task.id)),
    },
    {
      key: "place",
      label: task.start === null ? planner.words.place : "Move",
      icon: task.start === null ? IconCalendarPlus : IconArrowsMove,
      run: () => planner.beginPlacing(task.id),
    },
    ...(task.start === null
      ? []
      : [
          {
            key: "back" as const,
            label: `Back to ${planner.words.waiting}`,
            icon: IconArrowBackUp,
            run: () => {
              planner.unschedule(task.id)
              refocus(task.id)
            },
          },
        ]),
    { key: "edit", label: "Edit", icon: IconPencil, run: () => planner.openEditor(task) },
    { key: "remove", label: "Remove", icon: IconTrash, run: () => planner.remove(task.id) },
  ]
}

/** The one button that runs the timer: it starts, pauses and resumes, and keeps its place. */
export const focusControl = (planner: Planner) => {
  const { subject, focusTask, running } = planner
  return {
    label: running ? "Pause" : focusTask === null ? "Start focus" : "Resume",
    icon: running ? IconPlayerPause : IconPlayerPlay,
    disabled: subject === null,
    run: () => {
      if (running) planner.pause()
      else if (subject !== null) planner.start(subject.id)
    },
  }
}
