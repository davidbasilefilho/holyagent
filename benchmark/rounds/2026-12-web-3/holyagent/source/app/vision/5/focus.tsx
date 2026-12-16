"use client"

import { Select } from "@base-ui/react/select"
import {
  IconCheck,
  IconChevronDown,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
} from "@tabler/icons-react"
import { useState } from "react"

import { formatDuration, formatTimer, scheduledTasks, unscheduledTasks } from "../../tide/data"
import { useFocusProgress } from "../../tide/use-tide"
import { usePebble } from "./context"
import { Jar } from "./jar"
import { CATEGORY_TONE } from "./meta"
import { Tip } from "./tip"

import styles from "./focus.module.css"
import tones from "./tones.module.css"
import ui from "./ui.module.css"

/** Time as fixed-width characters, so the numerals never jitter while they count. */
function Numerals({ text }: { readonly text: string }) {
  return (
    <span className={styles.digits} aria-hidden="true">
      {text.split("").map((char, index) => (
        <span key={index} className={/\d/.test(char) ? styles.digit : styles.mark}>
          {char}
        </span>
      ))}
    </span>
  )
}

/** The focus timer: a jar that fills with water as the session runs, big numerals and the controls. */
export function Focus() {
  const api = usePebble()
  const { tasks, timer, activeTask } = api.tide
  const [picked, setPicked] = useState<string | null>(null)

  const choices = [
    ...scheduledTasks(tasks).filter((task) => !task.done),
    ...unscheduledTasks(tasks).filter((task) => !task.done),
  ]
  const task = activeTask ?? choices.find((choice) => choice.id === picked) ?? choices[0] ?? null
  const progress = useFocusProgress(task, timer)

  const running = task !== null && timer.status === "running" && timer.taskId === task.id
  const paused = task !== null && timer.status === "paused" && timer.taskId === task.id
  const active = running || paused
  const over = progress.overMs > 0
  const percent = Math.round(progress.fraction * 100)

  if (task === null) {
    return (
      <section className={styles.focus} aria-labelledby="focus-title">
        <h2 id="focus-title" className={styles.title}>
          Focus
        </h2>
        <div className={styles.empty}>
          <p className={styles.emptyText}>Every pebble is done. Add one to fill the jar again.</p>
          <button
            type="button"
            className={`${ui.btn} ${ui.primary}`}
            onClick={(event) => api.openEditor(null, event.currentTarget)}
          >
            <IconPlus size={20} stroke={2.6} aria-hidden="true" />
            Add pebble
          </button>
        </div>
      </section>
    )
  }

  const tone = CATEGORY_TONE[task.category]
  const clock = over ? `+${formatTimer(progress.overMs)}` : formatTimer(progress.remainingMs)
  const focusedMinutes = Math.round(progress.focusedMs / 60_000)

  let status: string
  if (over) status = `Planned time is up, ${formatTimer(progress.overMs)} over`
  else if (running) status = `Focusing, ${percent}% of ${formatDuration(task.minutes)} used`
  else if (paused) status = `Paused at ${percent}% of ${formatDuration(task.minutes)}`
  else if (focusedMinutes > 0) {
    status = `${formatDuration(focusedMinutes)} focused so far, ${formatDuration(task.minutes)} planned`
  } else status = `${formatDuration(task.minutes)} planned`

  const jarLabel = `Jar ${percent}% full: ${formatDuration(focusedMinutes)} focused of ${formatDuration(task.minutes)} planned`
  const remainingSpoken = over
    ? `${formatTimer(progress.overMs)} over the plan`
    : `${formatTimer(progress.remainingMs)} left`

  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <h2 id="focus-title" className={styles.title}>
        Focus
      </h2>

      <Select.Root
        value={task.id}
        onValueChange={(value) => setPicked(value)}
        disabled={active}
        items={choices.map((choice) => ({ value: choice.id, label: choice.title }))}
      >
        <div className={styles.picker}>
          <Select.Label className={styles.pickLabel}>Pebble to focus on</Select.Label>
          <Select.Trigger className={`${styles.pick} ${tones[tone]}`}>
            <span className={styles.pickSwatch} aria-hidden="true" />
            <Select.Value className={styles.pickValue} />
            <Select.Icon className={styles.pickIcon}>
              <IconChevronDown size={20} stroke={2.6} aria-hidden="true" />
            </Select.Icon>
          </Select.Trigger>
        </div>
        <Select.Portal container={api.portal}>
          <Select.Positioner
            className={styles.positioner}
            sideOffset={8}
            alignItemWithTrigger={false}
          >
            <Select.Popup className={styles.selectPopup}>
              <Select.List className={styles.selectList}>
                {choices.map((choice) => (
                  <Select.Item
                    key={choice.id}
                    value={choice.id}
                    className={`${styles.option} ${tones[CATEGORY_TONE[choice.category]]}`}
                  >
                    <span className={styles.pickSwatch} aria-hidden="true" />
                    <Select.ItemText className={styles.optionText}>{choice.title}</Select.ItemText>
                    <span className={styles.optionLength}>{formatDuration(choice.minutes)}</span>
                    <Select.ItemIndicator className={styles.optionCheck}>
                      <IconCheck size={18} stroke={3} aria-hidden="true" />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>

      <div className={styles.stage}>
        <Jar level={progress.fraction} tone={tone} running={running} label={jarLabel} />
        <div className={styles.shelf} aria-hidden="true" />
      </div>

      <div className={styles.readout}>
        <p className={styles.time} role="timer" data-over={over || undefined}>
          <Numerals text={clock} />
          <span className={ui.sr}>{remainingSpoken}</span>
        </p>
        <p className={styles.status}>{status}</p>
      </div>

      <div className={styles.controls}>
        {running ? (
          <button
            type="button"
            className={`${ui.btn} ${ui.primary} ${ui.big}`}
            onClick={() => api.pauseFocus()}
          >
            <IconPlayerPauseFilled size={26} aria-hidden="true" />
            Pause
          </button>
        ) : paused ? (
          <button
            type="button"
            className={`${ui.btn} ${ui.primary} ${ui.big}`}
            onClick={() => api.resumeFocus()}
          >
            <IconPlayerPlayFilled size={26} aria-hidden="true" />
            Resume
          </button>
        ) : (
          <button
            type="button"
            className={`${ui.btn} ${ui.primary} ${ui.big}`}
            onClick={() => api.startFocus(task)}
          >
            <IconPlayerPlayFilled size={26} aria-hidden="true" />
            Start focus
          </button>
        )}
        {active ? (
          <Tip label="Stop and keep the time">
            <button
              type="button"
              className={`${ui.btn} ${ui.quiet} ${ui.bigRound}`}
              aria-label="Stop focus"
              onClick={() => api.stopFocus()}
            >
              <IconPlayerStopFilled size={24} aria-hidden="true" />
            </button>
          </Tip>
        ) : null}
      </div>
    </section>
  )
}
