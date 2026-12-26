"use client"

import {
  IconCheck,
  IconArrowBackUp,
  IconCalendarPlus,
  IconInbox,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTrash,
  type TablerIcon,
} from "@tabler/icons-react"

import type { Task } from "./data"
import type { Styles } from "./parts"
import { usePlanner } from "./planner"
import { canStart, secondsLeft } from "./state"

export interface TaskAction {
  readonly key: "start" | "done" | "move" | "shelf" | "edit" | "remove"
  readonly label: string
  readonly icon: TablerIcon
  readonly run: () => void
  readonly disabled?: boolean
}

/**
 * Everything that can be done to one task, in one order everywhere. A vision names its waiting
 * list in `shelf` and leaves out what it offers elsewhere.
 */
export const useTaskActions = (
  task: Task | undefined,
  { shelf, without = [] }: { shelf: string; without?: ReadonlyArray<TaskAction["key"]> },
): ReadonlyArray<TaskAction> => {
  const planner = usePlanner()
  if (task === undefined) return []
  const { id, start, done } = task
  const actions: ReadonlyArray<TaskAction> = [
    {
      key: "start",
      label: "Start focus",
      icon: IconPlayerPlayFilled,
      run: () => {
        planner.start(id)
      },
      disabled: !canStart(task) || (planner.running && planner.timerTask?.id === id),
    },
    {
      key: "done",
      label: done ? "Reopen" : "Done",
      icon: done ? IconArrowBackUp : IconCheck,
      run: () => planner.toggleDone(id),
    },
    {
      key: "move",
      label: start === null ? "Schedule" : "Move",
      icon: IconCalendarPlus,
      run: () => planner.place(id),
    },
    ...(start === null
      ? []
      : [
          {
            key: "shelf" as const,
            label: shelf,
            icon: IconInbox,
            run: () => planner.unschedule(id),
          },
        ]),
    { key: "edit", label: "Edit", icon: IconPencil, run: () => planner.edit(task) },
    { key: "remove", label: "Remove", icon: IconTrash, run: () => planner.remove(id) },
  ]
  return actions.filter(({ key }) => !without.includes(key))
}

/**
 * The buttons of the focus timer. The first one stays the same element as it turns from start to
 * pause to resume, so the keyboard stays on it. Reads `focusButtons`, `primary` and `button`.
 */
export function FocusButtons({ styles }: { readonly styles: Styles }) {
  const planner = usePlanner()
  const { focusTask: task, running, timerTask } = planner
  const spent = task !== undefined && secondsLeft(task) === 0
  const [label, Icon, run] =
    task === undefined
      ? (["Start focus", IconPlayerPlayFilled, undefined] as const)
      : running
        ? (["Pause", IconPlayerPauseFilled, planner.pause] as const)
        : task.done
          ? (["Reopen task", IconArrowBackUp, () => planner.toggleDone(task.id)] as const)
          : spent
            ? (["Add 15 minutes", IconPlus, () => planner.extend(task.id)] as const)
            : ([
                timerTask === undefined ? "Start focus" : "Resume",
                IconPlayerPlayFilled,
                () => planner.start(task.id),
              ] as const)
  return (
    <div className={styles["focusButtons"]}>
      <button
        type="button"
        data-start=""
        className={styles["primary"]}
        disabled={run === undefined}
        onClick={run}
      >
        <Icon size={18} aria-hidden="true" />
        {label}
      </button>
      {timerTask !== undefined && (
        <button type="button" className={styles["button"]} onClick={planner.stop}>
          <IconPlayerStopFilled size={18} aria-hidden="true" />
          Stop
        </button>
      )}
    </div>
  )
}
