"use client"

import { Select } from "@base-ui/react/select"
import {
  IconCheck,
  IconChevronDown,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
} from "@tabler/icons-react"
import { useId } from "react"

import { categoryLabel, formatDuration, type Task } from "../../tide/data"
import { useFocusProgress, type TimerState } from "../../tide/use-tide"
import { Mark } from "./controls"
import { countdown, vars } from "./model"

import styles from "./focus.module.css"
import shared from "./shared.module.css"

interface FocusPanelProps {
  readonly timer: TimerState
  /** The task the timer runs on, or the one it will start on. */
  readonly target: Task | null
  /** The tasks that can be picked while the timer is idle. */
  readonly options: readonly Task[]
  readonly onPick: (id: string) => void
  readonly onStart: (task: Task) => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
}

/** The focus panel: the countdown, the current task and the timer controls. */
export function FocusPanel({
  timer,
  target,
  options,
  onPick,
  onStart,
  onPause,
  onResume,
  onStop,
}: FocusPanelProps) {
  const headingId = useId()
  const progress = useFocusProgress(target, timer)
  const active = target !== null && timer.taskId === target.id && timer.status !== "idle"
  const running = active && timer.status === "running"
  const paused = active && timer.status === "paused"
  const over = progress.overMs > 0

  const state = over && running ? "over" : running ? "running" : paused ? "paused" : "idle"
  const status =
    state === "over"
      ? "Over plan"
      : state === "running"
        ? "Focusing"
        : state === "paused"
          ? "Paused"
          : target === null
            ? "Nothing to focus on"
            : "Ready"
  const clock = over ? `+${countdown(progress.overMs, "down")}` : countdown(progress.remainingMs)
  const items = options.map((task) => ({ value: task.id, label: task.title }))

  return (
    <section className={styles.panel} aria-labelledby={headingId} data-state={state}>
      <div className={styles.head}>
        <h2 id={headingId} className={styles.heading}>
          Focus
        </h2>
        <span className={styles.status} data-state={state}>
          {status}
        </span>
      </div>

      {target === null ? (
        <p className={styles.empty}>
          Every task is done. Add one in the inbox to start another focus session.
        </p>
      ) : (
        <>
          {active ? (
            <p className={styles.current}>
              <Mark category={target.category} />
              <span className={styles.currentTitle}>{target.title}</span>
              <span className={shared.srOnly}>, {categoryLabel(target.category)}</span>
            </p>
          ) : (
            <Select.Root
              value={target.id}
              items={items}
              onValueChange={(value) => {
                if (typeof value === "string") onPick(value)
              }}
            >
              <Select.Trigger className={styles.select} aria-label="Task to focus on">
                <Mark category={target.category} />
                <span className={styles.selectValue}>
                  <Select.Value />
                </span>
                <Select.Icon className={styles.selectIcon}>
                  <IconChevronDown size={16} stroke={2} aria-hidden="true" />
                </Select.Icon>
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner
                  className={shared.positioner}
                  sideOffset={4}
                  alignItemWithTrigger={false}
                >
                  <Select.Popup className={`${shared.tokens} ${styles.popup}`}>
                    <Select.List className={styles.list}>
                      {options.map((task) => (
                        <Select.Item key={task.id} value={task.id} className={styles.option}>
                          <Select.ItemIndicator className={styles.optionCheck}>
                            <IconCheck size={14} stroke={2.5} aria-hidden="true" />
                          </Select.ItemIndicator>
                          <span className={styles.optionMark}>
                            <Mark category={task.category} />
                          </span>
                          <Select.ItemText className={styles.optionText}>
                            {task.title}
                          </Select.ItemText>
                          <span className={styles.optionLength}>
                            {formatDuration(task.minutes)}
                          </span>
                        </Select.Item>
                      ))}
                    </Select.List>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          )}

          <div
            className={styles.clock}
            role="timer"
            aria-label={over ? "Time over plan" : "Time left"}
            data-state={state}
          >
            {clock}
          </div>
          <div className={styles.bar} aria-hidden="true">
            <span
              className={styles.barFill}
              style={vars({ "--f": progress.fraction })}
              data-state={state}
            />
          </div>
          <dl className={styles.figures}>
            <div>
              <dt>Planned</dt>
              <dd>{formatDuration(target.minutes)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{formatDuration(Math.floor(progress.focusedMs / 60_000))}</dd>
            </div>
          </dl>

          <div className={styles.controls}>
            {running ? (
              <button type="button" className={shared.btn} onClick={onPause}>
                <IconPlayerPause size={18} stroke={1.75} aria-hidden="true" />
                Pause
              </button>
            ) : paused ? (
              <button
                type="button"
                className={`${shared.btn} ${shared.btnFocus}`}
                onClick={onResume}
              >
                <IconPlayerPlay size={18} stroke={1.75} aria-hidden="true" />
                Resume
              </button>
            ) : (
              <button
                type="button"
                className={`${shared.btn} ${shared.btnFocus}`}
                onClick={() => onStart(target)}
              >
                <IconPlayerPlay size={18} stroke={1.75} aria-hidden="true" />
                Start focus
              </button>
            )}
            {active ? (
              <button type="button" className={shared.btn} onClick={onStop}>
                <IconPlayerStop size={18} stroke={1.75} aria-hidden="true" />
                Stop
              </button>
            ) : null}
          </div>
        </>
      )}
    </section>
  )
}
