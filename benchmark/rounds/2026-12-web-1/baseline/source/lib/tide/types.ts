/** The kind of a task, which every vision shows in its own way. */
export type Category = "focus" | "meet" | "admin" | "life"

/** A task of today. Times are minutes since local midnight; durations are minutes. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly note: string
  readonly category: Category
  /** Planned length, in minutes. */
  readonly duration: number
  /** Start on today's timeline in minutes since midnight, or `null` while unscheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Focus time banked on this task by finished or paused runs of the timer, in ms. */
  readonly focusedMs: number
}

/** The fields a person can set when adding or editing a task. */
export interface TaskDraft {
  readonly title: string
  readonly note?: string
  readonly category?: Category
  readonly duration?: number
  readonly start?: number | null
}

/** One uninterrupted run of the focus timer, drawn on the timeline. Minutes since midnight (fractional). */
export interface FocusRun {
  readonly taskId: string
  readonly from: number
  readonly to: number
}

/** The focus timer. `bankedMs` is the time of earlier runs in this session; `runStartedAt` is set while running. */
export interface FocusState {
  readonly taskId: string
  readonly status: "running" | "paused"
  readonly bankedMs: number
  /** Epoch ms at which the current run started, or `null` while paused. */
  readonly runStartedAt: number | null
}

export interface TideState {
  readonly tasks: readonly Task[]
  readonly focus: FocusState | null
  /** Completed runs of the timer today, oldest first. */
  readonly runs: readonly FocusRun[]
}

/** A focus session recorded on a day of the past week. */
export interface PastSession {
  readonly title: string
  readonly category: Category
  /** Minutes since midnight. */
  readonly start: number
  readonly minutes: number
}

/** A day of the past week, as the weekly review sees it. */
export interface PastDay {
  /** 0 = Monday … 6 = Sunday. */
  readonly weekday: number
  readonly plannedMinutes: number
  readonly tasksPlanned: number
  readonly tasksDone: number
  readonly sessions: readonly PastSession[]
  /** A one-line note the person wrote at the end of the day. */
  readonly note: string
}
