"use client"

import { Progress } from "@base-ui/react/progress"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react"

import type { Task } from "../../_tide/data"
import { useNow } from "../../_tide/hooks"
import { taskFocusedSec, taskProgress, taskRemainingSec, type Timer } from "../../_tide/store"
import { formatDuration, formatTimer } from "../../_tide/time"
import { nextUp, timerParts } from "./lib"
import { FluidBar } from "./ui"

import styles from "./chrome.module.css"
import ui from "./ui.module.css"

/** What the Focus command does right now, so its label says it. */
export type FocusAction = "start" | "pause" | "resume"

const FOCUS_LABELS: Readonly<Record<FocusAction, string>> = {
  start: "Focus",
  pause: "Pause",
  resume: "Resume",
}

/** The ticking clock at the right of the command bar; placeholders until the page is hydrated. */
function Clock() {
  const now = useNow()
  const date = now === null ? null : new Date(now)
  return (
    <div className={styles.clock}>
      <span className={styles.clockTime}>
        {date === null ? "--:--:--" : date.toLocaleTimeString("en-GB")}
      </span>
      <span className={styles.clockDate}>
        {date === null
          ? "--- -- ---"
          : date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
      </span>
    </div>
  )
}

interface CommandBarProps {
  readonly focusAction: FocusAction
  readonly onNew: () => void
  readonly onFocus: () => void
  readonly onHelp: () => void
}

/** The top bar: the shortcuts that always work, and the view tabs. Render it inside `Tabs.Root`. */
export function CommandBar({ focusAction, onNew, onFocus, onHelp }: CommandBarProps) {
  return (
    <header className={styles.commandBar}>
      <h1 className={styles.brand}>
        <span className={styles.brandMark}>TIDE</span>
        <span>TICKER</span>
      </h1>
      <div className={styles.commands}>
        <button type="button" className={styles.command} aria-keyshortcuts="N" onClick={onNew}>
          <span className={ui.key} aria-hidden="true">
            [N]
          </span>
          New task
        </button>
        <button
          type="button"
          className={`${styles.command} ${styles.commandWide}`}
          aria-keyshortcuts="F"
          onClick={onFocus}
        >
          <span className={ui.key} aria-hidden="true">
            [F]
          </span>
          {FOCUS_LABELS[focusAction]}
        </button>
        <button type="button" className={styles.command} aria-keyshortcuts="?" onClick={onHelp}>
          <span className={ui.key} aria-hidden="true">
            [?]
          </span>
          Help
        </button>
      </div>
      <Tabs.List className={styles.tabs} aria-label="Views">
        <Tabs.Tab value="today" className={styles.tab} aria-keyshortcuts="1">
          <span className={styles.tabKey} aria-hidden="true">
            [1]
          </span>
          Today
        </Tabs.Tab>
        <Tabs.Tab value="week" className={styles.tab} aria-keyshortcuts="2">
          <span className={styles.tabKey} aria-hidden="true">
            [2]
          </span>
          Week
        </Tabs.Tab>
      </Tabs.List>
      <Clock />
    </header>
  )
}

interface StatusBarProps {
  readonly timer: Timer
  /** The task the timer is on, running or paused. */
  readonly activeTask: Task | null
  /** The selected task, which Start focuses on while the timer is idle. */
  readonly selected: Task | null
  /** Where Start looks for the task that is up next when nothing is selected. */
  readonly scheduled: readonly Task[]
  readonly unscheduled: readonly Task[]
  readonly onToggle: () => void
  readonly onStop: () => void
}

/** The status bar: pixel digits, a character-block bar of the planned time, and the controls. */
export function StatusBar({
  timer,
  activeTask,
  selected,
  scheduled,
  unscheduled,
  onToggle,
  onStop,
}: StatusBarProps) {
  const now = useNow()
  const task = activeTask ?? selected ?? nextUp(scheduled, unscheduled, now)
  const idle = timer.status === "idle"
  const secondsLeft = task === null ? null : taskRemainingSec(task, timer, now)
  const parts = secondsLeft === null ? null : timerParts(secondsLeft)
  const over = !idle && secondsLeft !== null && secondsLeft < 0
  const progress = task === null ? 0 : taskProgress(task, timer, now)
  const percent = Math.round(progress * 100)
  const toggleLabel =
    timer.status === "running" ? "Pause" : timer.status === "paused" ? "Resume" : "Start"
  const stateLabel = over
    ? "Over time"
    : timer.status === "running"
      ? "Running"
      : timer.status === "paused"
        ? "Paused"
        : task === null
          ? "Idle"
          : "Up next"

  return (
    <section className={styles.status} aria-label="Focus timer">
      <div
        className={styles.digits}
        role="timer"
        data-state={timer.status}
        data-dim={idle ? "" : undefined}
        data-over={over ? "" : undefined}
      >
        {parts === null ? (
          <>
            <span aria-hidden="true">--</span>
            <span className={styles.colon} aria-hidden="true">
              :
            </span>
            <span aria-hidden="true">--</span>
            <span className={ui.srOnly}>No task to time</span>
          </>
        ) : (
          <>
            <span aria-hidden="true">{parts.sign}</span>
            <span aria-hidden="true">{parts.head}</span>
            <span className={styles.colon} aria-hidden="true">
              :
            </span>
            <span aria-hidden="true">{parts.seconds}</span>
            <span className={ui.srOnly}>
              {over ? "Over time by " : "Time left "}
              {parts.spoken}
            </span>
          </>
        )}
      </div>

      <div className={styles.info}>
        <div className={styles.infoHead}>
          <span className={styles.chip} data-state={timer.status} data-over={over ? "" : undefined}>
            {timer.status === "running" && !over ? (
              <span className={styles.dot} aria-hidden="true" />
            ) : null}
            {timer.status === "paused" ? (
              <IconPlayerPauseFilled size={12} aria-hidden="true" />
            ) : null}
            {stateLabel.toUpperCase()}
          </span>
          <p className={styles.infoTitle}>
            {task === null ? "No task to focus on. Press N to add one." : task.title}
          </p>
        </div>
        <Progress.Root
          className={styles.progress}
          value={percent}
          aria-label={task === null ? "Planned time used" : `Planned time used on ${task.title}`}
          getAriaValueText={(_formatted, value) => `${value ?? 0} percent of the planned time`}
        >
          <Progress.Track className={styles.progressTrack}>
            <FluidBar fraction={progress} />
          </Progress.Track>
          <Progress.Value className={styles.progressValue}>
            {(_formatted, value) => `${Math.round(value ?? 0)}%`}
          </Progress.Value>
        </Progress.Root>
        <p className={styles.figures}>
          <span>
            Focused <b>{task === null ? "0:00" : formatTimer(taskFocusedSec(task, timer, now))}</b>
          </span>
          <span>
            Planned <b>{task === null ? "0m" : formatDuration(task.durationMin)}</b>
          </span>
        </p>
      </div>

      <div className={styles.buttons}>
        <button
          type="button"
          className={ui.btn}
          data-primary=""
          disabled={idle && task === null}
          aria-keyshortcuts="F"
          onClick={onToggle}
        >
          {timer.status === "running" ? (
            <IconPlayerPauseFilled size={16} aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled size={16} aria-hidden="true" />
          )}
          {toggleLabel}
          <span className={ui.key} aria-hidden="true">
            [F]
          </span>
        </button>
        <button
          type="button"
          className={ui.btn}
          disabled={idle}
          aria-keyshortcuts="S"
          onClick={onStop}
        >
          <IconPlayerStopFilled size={16} aria-hidden="true" />
          Stop
          <span className={ui.key} aria-hidden="true">
            [S]
          </span>
        </button>
      </div>
    </section>
  )
}
