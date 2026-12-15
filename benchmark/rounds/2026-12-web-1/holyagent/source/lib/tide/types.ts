/** The kinds of work a task can be, shared by every vision. Colors belong to each vision. */
export type TagId = "deep" | "admin" | "meeting" | "personal" | "learning"

export interface Tag {
  readonly id: TagId
  readonly label: string
}

/** A task on today's plan. Times on the timeline are minutes since local midnight. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly notes: string
  readonly tag: TagId
  /** Planned length in minutes; also the block's length on the timeline. */
  readonly estimate: number
  /** Start on today's timeline in minutes since midnight, or null when unscheduled. */
  readonly start: number | null
  readonly done: boolean
  /** Focus time from finished timer segments, in milliseconds. */
  readonly focusedMs: number
}

/** A finished stretch of focus on a task, in minutes since local midnight (fractions allowed). */
export interface FocusSession {
  readonly id: string
  readonly taskId: string
  readonly startMin: number
  readonly endMin: number
}

/** The focus timer. Timestamps are epoch milliseconds and only ever set on the client. */
export interface Timer {
  readonly taskId: string
  readonly status: "running" | "paused"
  /** When the current running segment began, or null while paused. */
  readonly segmentStart: number | null
  /** Time from earlier segments of this run, in milliseconds. */
  readonly elapsedMs: number
}

export interface TideState {
  readonly tasks: readonly Task[]
  readonly sessions: readonly FocusSession[]
  readonly timer: Timer | null
  readonly nextId: number
}

export type Weekday = "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun"

/** One task of a past day, as the weekly review sees it. */
export interface ReviewTask {
  readonly title: string
  readonly tag: TagId
  /** Minutes since midnight. */
  readonly start: number
  readonly estimate: number
  readonly focusedMin: number
  readonly done: boolean
}

/** One day of the weekly review, with totals derived from its tasks. */
export interface ReviewDay {
  readonly weekday: Weekday
  readonly label: string
  readonly tasks: readonly ReviewTask[]
  readonly plannedMin: number
  readonly focusedMin: number
  readonly tasksPlanned: number
  readonly tasksDone: number
  /** Focused minutes per tag. */
  readonly focusedByTag: Readonly<Record<TagId, number>>
  /** How the day felt, from 1 (rough) to 5 (great). */
  readonly mood: 1 | 2 | 3 | 4 | 5
  readonly note: string
}

export interface ReviewTotals {
  readonly plannedMin: number
  readonly focusedMin: number
  readonly tasksPlanned: number
  readonly tasksDone: number
}

export interface WeekReview {
  /** Always the previous calendar week, Monday to Sunday. */
  readonly title: string
  readonly days: readonly ReviewDay[]
  readonly totals: ReviewTotals
  /** The week before, for comparison. */
  readonly previous: ReviewTotals
  readonly focusedByTag: Readonly<Record<TagId, number>>
  /** The tasks with the most focus time, most first. */
  readonly topTasks: readonly ReviewTask[]
  /** Consecutive days with at least an hour of focus, ending on Friday. */
  readonly streakDays: number
}
