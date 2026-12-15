/** The kinds of work a task can be. Each vision picks its own colors for them. */
export type TagId = "deep" | "meet" | "admin" | "learn" | "life"

export interface Tag {
  readonly id: TagId
  readonly label: string
}

/** A task. `startMin` is minutes after midnight today, or `null` while unscheduled. */
export interface Task {
  readonly id: string
  readonly title: string
  readonly notes: string
  readonly tag: TagId
  readonly durationMin: number
  readonly startMin: number | null
  readonly done: boolean
  /** Focus time already banked on the task, not counting a session that is running now. */
  readonly focusedMs: number
}

/** The fields a person can set when adding or editing a task. */
export interface TaskInput {
  readonly title: string
  readonly notes?: string
  readonly tag?: TagId
  readonly durationMin?: number
  readonly startMin?: number | null
}

/** A finished stretch of focus today, in (fractional) minutes after midnight. */
export interface FocusSegment {
  readonly taskId: string
  readonly startMin: number
  readonly endMin: number
}

/** The focus timer. A session is made of segments split by pauses. */
export interface FocusState {
  readonly taskId: string
  readonly status: "running" | "paused"
  /** Epoch ms when the running segment began, `null` while paused. */
  readonly segmentStartedAt: number | null
  /** Minute of the day when the running segment began, `null` while paused. */
  readonly segmentStartMin: number | null
  /** Focus time of the closed segments of this session. */
  readonly accumulatedMs: number
}

export interface TideState {
  readonly tasks: readonly Task[]
  readonly segments: readonly FocusSegment[]
  readonly focus: FocusState | null
}

/** A block of focus on a past day, in minutes after midnight. */
export interface ReviewBlock {
  readonly startMin: number
  readonly endMin: number
  readonly tag: TagId
}

/** One day of the weekly review. */
export interface ReviewDay {
  /** Short weekday, e.g. "Mon". */
  readonly day: string
  /** Full weekday, e.g. "Monday". */
  readonly dayLong: string
  /** Days before today: the last day of the review is 1. */
  readonly daysAgo: number
  readonly plannedMin: number
  readonly focusedMin: number
  readonly tasksPlanned: number
  readonly tasksDone: number
  readonly blocks: readonly ReviewBlock[]
  /** A one-line note about the day. */
  readonly note: string
}

export interface WeekSummary {
  readonly plannedMin: number
  readonly focusedMin: number
  readonly tasksPlanned: number
  readonly tasksDone: number
  readonly sessions: number
  readonly longestBlockMin: number
  /** Focused ÷ planned, from 0 to 1 (can exceed 1). */
  readonly focusRatio: number
  /** Done ÷ planned tasks, from 0 to 1. */
  readonly completion: number
  readonly bestDay: ReviewDay
  readonly quietestDay: ReviewDay
  /** Minutes of focus per tag, largest first. */
  readonly byTag: readonly { readonly tag: TagId; readonly minutes: number }[]
  /** Focus minutes per hour of the day across the week (24 entries). */
  readonly byHour: readonly number[]
  /** Change against the week before, as fractions (0.12 = 12% more). */
  readonly delta: {
    readonly plannedMin: number
    readonly focusedMin: number
    readonly tasksDone: number
  }
}
