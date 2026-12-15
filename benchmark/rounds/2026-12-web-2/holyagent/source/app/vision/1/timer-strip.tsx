"use client"

/** The focus timer, set as a strip under the masthead: large serif numerals and its controls. */

import { Select } from "@base-ui/react/select"
import {
  IconChevronDown,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconCheck,
} from "@tabler/icons-react"
import { useId, useState } from "react"

import { TAG_LABELS } from "../../_tide/data"
import { timerRunSec, taskFocusedSec, taskRemainingSec, type Tide } from "../../_tide/store"
import { formatClock, formatDuration, formatTimer, minuteOfDay, speakDuration } from "../../_tide/time"
import styles from "./broadsheet.module.css"
import overlays from "./overlays.module.css"
import { Numerals, usePortalContainer } from "./ui"

interface TimerStripProps {
  readonly tide: Tide
  readonly now: number | null
  readonly announce: (message: string) => void
}

export function TimerStrip({ tide, now, announce }: TimerStripProps) {
  const container = usePortalContainer()
  const labelId = useId()
  const [chosenId, setChosenId] = useState<string | null>(null)
  const { timer, activeTask } = tide

  const open = tide.tasks.filter((task) => !task.done)
  // With nothing chosen, offer the task now under way or the next one, else the first open one.
  const nowMin = now === null ? null : minuteOfDay(now)
  const upcoming =
    nowMin === null
      ? undefined
      : open.find((task) => task.start !== null && task.start + task.durationMin > nowMin)
  const fallback = open.find((task) => task.start !== null) ?? open[0]
  const offered = upcoming ?? fallback
  const chosen = open.find((task) => task.id === chosenId)
  const subject = activeTask ?? chosen ?? offered ?? null

  const remaining = subject === null ? 0 : taskRemainingSec(subject, timer, now)
  const runSec = timerRunSec(timer, now)
  const over = remaining < 0
  const state = timer.status

  const start = () => {
    if (subject === null) return
    tide.startFocus(subject.id)
    announce(`Focus started on ${subject.title}.`)
  }
  const pause = () => {
    tide.pauseFocus()
    if (subject !== null) {
      announce(`Paused. ${speakDuration(Math.max(0, Math.round(remaining / 60)))} left on ${subject.title}.`)
    }
  }
  const resume = () => {
    tide.resumeFocus()
    if (subject !== null) announce(`Resumed focus on ${subject.title}.`)
  }
  const stop = () => {
    tide.stopFocus()
    if (subject !== null) {
      announce(`Stopped. ${speakDuration(Math.round(runSec / 60))} of focus logged on ${subject.title}.`)
    }
  }

  return (
    <section
      className={styles.strip}
      aria-label="Focus timer"
      data-focus-strip=""
      data-state={state}
      data-ready={now !== null ? "" : undefined}
    >
      <div className={styles.stripInner}>
        <div className={styles.readout}>
          <p className={styles.kicker} id={labelId}>
            {over ? "Over plan by" : "Time left"}
          </p>
          <p
            className={styles.clock}
            role="timer"
            aria-labelledby={labelId}
            data-over={over ? "" : undefined}
          >
            <Numerals text={subject === null ? "0:00" : formatTimer(over ? -remaining : remaining)} />
          </p>
        </div>

        <div className={styles.subject}>
          {state === "idle" ? (
            open.length === 0 ? (
              <>
                <p className={styles.subjectTitle}>Every task is done</p>
                <p className={styles.subjectMeta}>Add a task to start another focus run.</p>
              </>
            ) : (
              <>
                <Select.Root
                  items={open.map((task) => ({ value: task.id, label: task.title }))}
                  value={subject?.id ?? null}
                  onValueChange={(value) => setChosenId(value)}
                >
                  <Select.Label className={styles.kicker}>Focus on</Select.Label>
                  <Select.Trigger className={styles.picker}>
                    <Select.Value className={styles.pickerValue} />
                    <Select.Icon className={styles.pickerIcon}>
                      <IconChevronDown aria-hidden="true" size={18} stroke={1.75} />
                    </Select.Icon>
                  </Select.Trigger>
                  <Select.Portal container={container}>
                    <Select.Positioner
                      className={overlays.positioner}
                      sideOffset={6}
                      alignItemWithTrigger={false}
                    >
                      <Select.Popup className={overlays.selectPopup}>
                        <Select.List className={overlays.selectList}>
                          {open.map((task) => (
                            <Select.Item key={task.id} value={task.id} className={overlays.selectItem}>
                              <Select.ItemIndicator className={overlays.selectCheck}>
                                <IconCheck aria-hidden="true" size={14} stroke={2.5} />
                              </Select.ItemIndicator>
                              <Select.ItemText className={overlays.selectText}>{task.title}</Select.ItemText>
                              <span className={overlays.selectHint}>
                                {task.start === null ? "Unscheduled" : formatClock(task.start)}
                              </span>
                            </Select.Item>
                          ))}
                        </Select.List>
                      </Select.Popup>
                    </Select.Positioner>
                  </Select.Portal>
                </Select.Root>
                {subject === null ? null : (
                  <p className={styles.subjectMeta}>
                    {formatDuration(subject.durationMin)} planned, {TAG_LABELS[subject.tag]}
                    {subject.start === null
                      ? ". Starting puts it on the ledger at the current time."
                      : `, ${formatClock(subject.start)}.`}
                  </p>
                )}
              </>
            )
          ) : (
            <>
              <p className={styles.kicker} data-live={state === "running" ? "" : undefined}>
                {state === "running" ? "On the clock" : "Paused on"}
              </p>
              <p className={styles.subjectTitle}>{subject?.title}</p>
              <p className={styles.subjectMeta}>
                This run {formatTimer(runSec)}
                {subject === null
                  ? ""
                  : `, ${formatDuration(taskFocusedSec(subject, timer, now) / 60)} of ${formatDuration(subject.durationMin)} focused.`}
              </p>
            </>
          )}
        </div>

        <div className={styles.controls}>
          {state === "idle" ? (
            <button
              type="button"
              className={styles.button}
              data-primary=""
              onClick={start}
              disabled={subject === null}
            >
              <IconPlayerPlay aria-hidden="true" size={18} stroke={2} />
              Start focus
            </button>
          ) : (
            <>
              {state === "running" ? (
                <button type="button" className={styles.button} data-primary="" onClick={pause}>
                  <IconPlayerPause aria-hidden="true" size={18} stroke={2} />
                  Pause
                </button>
              ) : (
                <button type="button" className={styles.button} data-primary="" onClick={resume}>
                  <IconPlayerPlay aria-hidden="true" size={18} stroke={2} />
                  Resume
                </button>
              )}
              <button type="button" className={styles.button} onClick={stop}>
                <IconPlayerStop aria-hidden="true" size={18} stroke={2} />
                Stop
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
