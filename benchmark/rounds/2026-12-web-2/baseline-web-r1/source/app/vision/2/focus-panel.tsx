"use client"

import { Select } from "@base-ui/react/select"
import {
  IconCheck,
  IconChevronDown,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconRestore,
  IconRoute,
  IconTrash,
} from "@tabler/icons-react"

import {
  findFreeSlot,
  formatClock,
  formatDurationShort,
  formatTimer,
  minuteOfDay,
  sessionElapsedMs,
  speakTimer,
  TAG_LABEL,
  type Task,
  taskFocusedMs,
  taskProgress,
  taskRemainingMs,
  useTide,
} from "../../../lib/tide"
import styles from "./signal.module.css"
import { cx, TAG_CODE, tagVar } from "./signal-lib"

const SEGMENTS = 24

interface FocusPanelProps {
  readonly className?: string
  readonly task: Task | undefined
  readonly now: number | null
  readonly onSelect: (id: string) => void
  readonly onEdit: (id: string) => void
  readonly onPurge: (id: string) => void
}

/** The focus readout: the armed task's remaining time and the transport keys. */
export function FocusPanel({ className, task, now, onSelect, onEdit, onPurge }: FocusPanelProps) {
  const tide = useTide()
  const focus = tide.focus
  const focusTask = focus ? tide.getTask(focus.taskId) : undefined
  const isFocus = !!task && focus?.taskId === task.id
  const status = isFocus ? (focus?.status ?? "idle") : task ? "armed" : "idle"

  const remaining = task ? taskRemainingMs(task, focus, now) : 0
  const progress = task ? taskProgress(task, focus, now) : 0
  const over = remaining < 0
  const lit = Math.round(progress * SEGMENTS)
  const choices = tide.tasks.filter((t) => !t.done || t.id === task?.id)
  const items = choices.map((t) => ({ value: t.id, label: t.title }))

  const start = (t: Task) => {
    tide.startFocus(t.id)
    onSelect(t.id)
    tide.announce(
      focus && focus.taskId !== t.id
        ? `Switched focus to ${t.title}.`
        : `Focus started on ${t.title}. ${speakTimer(Math.max(0, taskRemainingMs(t, focus, Date.now())))} left.`,
    )
  }

  return (
    <section className={cx(styles.panel, styles.focus, className)} aria-labelledby="sig-focus-title">
      <div className={styles.panelHead}>
        <h2 id="sig-focus-title" className={styles.panelTitle}>
          <span className={styles.panelIndex}>03</span> Focus
        </h2>
        <p className={styles.status} data-status={status}>
          <span className={styles.statusLed} aria-hidden="true" />
          {status === "running" ? "Recording" : status === "paused" ? "Hold" : status === "armed" ? "Armed" : "Idle"}
        </p>
      </div>

      {focus && focusTask && !isFocus ? (
        <div className={styles.recStrip}>
          <span className={styles.recStripLed} data-status={focus.status} aria-hidden="true" />
          <span className={styles.recStripTitle}>
            {focus.status === "running" ? "Recording" : "Holding"}: {focusTask.title}
          </span>
          <span className={styles.recStripTime}>{formatTimer(sessionElapsedMs(focus, now))}</span>
          <button type="button" className={styles.keySmall} onClick={() => onSelect(focusTask.id)}>
            View
          </button>
        </div>
      ) : null}

      <Select.Root
        items={items}
        value={task?.id ?? null}
        onValueChange={(value) => {
          if (typeof value === "string") onSelect(value)
        }}
      >
        <div className={styles.armRow}>
          <Select.Label className={styles.armLabel}>Channel</Select.Label>
          <Select.Trigger className={styles.armTrigger}>
            <Select.Value className={styles.armValue} placeholder="Arm a task…" />
            <Select.Icon className={styles.armIcon}>
              <IconChevronDown size={14} aria-hidden="true" />
            </Select.Icon>
          </Select.Trigger>
        </div>
        <Select.Portal>
          <Select.Positioner className={styles.selectPositioner} sideOffset={4} alignItemWithTrigger={false}>
            <Select.Popup className={styles.selectPopup}>
              <Select.List className={styles.selectList}>
                {choices.map((t) => (
                  <Select.Item key={t.id} value={t.id} className={styles.selectItem} style={tagVar(t.tag)}>
                    <span className={styles.selectCode}>{TAG_CODE[t.tag]}</span>
                    <Select.ItemText className={styles.selectText}>{t.title}</Select.ItemText>
                    <Select.ItemIndicator className={styles.selectCheck}>
                      <IconCheck size={12} aria-hidden="true" />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>

      {task ? (
        <>
          <div className={styles.taskLine} style={tagVar(task.tag)}>
            <span className={styles.taskCode}>{TAG_CODE[task.tag]}</span>
            <span className={styles.taskName} data-done={task.done ? "" : undefined}>
              {task.title}
            </span>
            <span className={styles.taskWhen}>
              {task.startMin === null
                ? "QUEUE"
                : `${formatClock(task.startMin, "24h")}–${formatClock(task.startMin + task.durationMin, "24h")}`}
            </span>
          </div>

          <div
            className={styles.readout}
            data-over={over ? "" : undefined}
            data-status={status}
            role="timer"
            aria-label={`${over ? "Over by" : "Remaining"} ${speakTimer(remaining)} on ${task.title}`}
          >
            <span className={styles.readoutLabel} aria-hidden="true">
              {over ? "Over" : "Remaining"}
            </span>
            <span className={styles.readoutValue} aria-hidden="true">
              {now === null && isFocus ? "--:--" : formatTimer(Math.abs(remaining) + (over ? 0 : 999))}
            </span>
          </div>

          <div className={styles.meter} aria-hidden="true">
            {Array.from({ length: SEGMENTS }, (_, i) => (
              <span key={i} data-lit={i < lit ? "" : undefined} data-over={over ? "" : undefined} />
            ))}
          </div>

          <dl className={styles.subReadouts}>
            <div>
              <dt>Session</dt>
              <dd>{isFocus ? formatTimer(sessionElapsedMs(focus, now)) : "00:00"}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{formatDurationShort(taskFocusedMs(task, focus, now) / 60_000)}</dd>
            </div>
            <div>
              <dt>Planned</dt>
              <dd>{formatDurationShort(task.durationMin)}</dd>
            </div>
            <div>
              <dt>Tag</dt>
              <dd>{TAG_LABEL[task.tag]}</dd>
            </div>
          </dl>

          <fieldset className={styles.transport}>
            <legend className={styles.srOnly}>Focus timer</legend>
            {isFocus && focus?.status === "running" ? (
              <button
                type="button"
                className={styles.key}
                data-tone="amber"
                onClick={() => {
                  tide.pauseFocus()
                  tide.announce(`Paused. ${speakTimer(Math.max(0, remaining))} left on ${task.title}.`)
                }}
              >
                <IconPlayerPauseFilled size={16} aria-hidden="true" /> Pause
              </button>
            ) : isFocus && focus?.status === "paused" ? (
              <button
                type="button"
                className={styles.key}
                data-tone="cyan"
                onClick={() => {
                  tide.resumeFocus()
                  tide.announce(`Resumed focus on ${task.title}.`)
                }}
              >
                <IconPlayerPlayFilled size={16} aria-hidden="true" /> Resume
              </button>
            ) : (
              <button type="button" className={styles.key} data-tone="cyan" onClick={() => start(task)}>
                <IconPlayerPlayFilled size={16} aria-hidden="true" /> Start
              </button>
            )}
            <button
              type="button"
              className={styles.key}
              disabled={!isFocus}
              onClick={() => {
                const elapsed = sessionElapsedMs(focus, Date.now())
                tide.stopFocus()
                tide.announce(`Stopped. ${speakTimer(elapsed)} logged on ${task.title}.`)
              }}
            >
              <IconPlayerStopFilled size={16} aria-hidden="true" /> Stop
            </button>
            <button
              type="button"
              className={styles.key}
              aria-pressed={task.done}
              onClick={() => {
                tide.toggleDone(task.id)
                tide.announce(`${task.title} ${task.done ? "reopened" : "done"}.`)
              }}
            >
              {task.done ? (
                <IconRestore size={16} aria-hidden="true" />
              ) : (
                <IconCheck size={16} aria-hidden="true" />
              )}{" "}
              {task.done ? "Reopen" : "Done"}
            </button>
          </fieldset>
          <fieldset className={styles.transport}>
            <legend className={styles.srOnly}>Task</legend>
            <button
              type="button"
              className={styles.keyFlat}
              onClick={() => {
                if (task.startMin === null) {
                  const at = findFreeSlot(tide.tasks, task.durationMin, minuteOfDay(Date.now()), task.id)
                  tide.scheduleTask(task.id, at)
                  tide.announce(`${task.title} placed on the track at ${formatClock(at, "24h")}.`)
                } else {
                  tide.unscheduleTask(task.id)
                  tide.announce(`${task.title} moved back to the queue.`)
                }
              }}
            >
              <IconRoute size={14} aria-hidden="true" /> {task.startMin === null ? "To track" : "To queue"}
            </button>
            <button type="button" className={styles.keyFlat} onClick={() => onEdit(task.id)}>
              <IconPencil size={14} aria-hidden="true" /> Edit
            </button>
            <button
              type="button"
              className={styles.keyFlat}
              data-tone="danger"
              onClick={() => onPurge(task.id)}
            >
              <IconTrash size={14} aria-hidden="true" /> Delete
            </button>
          </fieldset>
        </>
      ) : (
        <div className={styles.noSignal}>
          <span className={styles.noSignalText}>No signal</span>
          <span>Pick a channel above, or select a block on the track.</span>
        </div>
      )}
    </section>
  )
}
