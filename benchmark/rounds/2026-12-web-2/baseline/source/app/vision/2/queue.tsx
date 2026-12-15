"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCheck,
  IconCornerDownLeft,
  IconGripVertical,
  IconPencil,
  IconPlayerPlayFilled,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { type FormEvent, type RefObject, useId, useState } from "react"

import {
  formatClock,
  formatDuration,
  formatDurationShort,
  type ScheduleDrag,
  TAG_LABEL,
  TAGS,
  type TagId,
  useTide,
} from "../../../lib/tide"
import styles from "./signal.module.css"
import { cx, parseCommand, TAG_CODE, tagVar } from "./signal-lib"

const QUICK_DURATIONS = [15, 25, 45, 60, 90] as const

interface QueueProps {
  readonly className?: string
  readonly ref: RefObject<HTMLElement | null>
  readonly drag: ScheduleDrag
  readonly selectedId: string | null
  readonly onSelect: (id: string) => void
  readonly onEdit: (id: string) => void
  readonly onPurge: (id: string) => void
  readonly onDetailedAdd: () => void
}

/** Unscheduled tasks and the command line that adds new ones. */
export function Queue({
  className,
  ref,
  drag,
  selectedId,
  onSelect,
  onEdit,
  onPurge,
  onDetailedAdd,
}: QueueProps) {
  const tide = useTide()
  const session = drag.drag
  const [command, setCommand] = useState("")
  const [tag, setTag] = useState<TagId>("deep")
  const [duration, setDuration] = useState(25)
  const inputId = useId()
  const hintId = useId()

  const parsed = parseCommand(command)
  const effectiveTag = parsed.tag ?? tag
  const effectiveDuration = parsed.durationMin ?? duration
  const dragTask = session ? tide.getTask(session.taskId) : undefined
  const releasing = session?.target?.kind === "tray" && dragTask?.startMin !== null && dragTask !== undefined

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!parsed.title) {
      tide.announce("Type a task name first.")
      return
    }
    const id = tide.addTask({
      title: parsed.title,
      tag: effectiveTag,
      durationMin: effectiveDuration,
      startMin: parsed.startMin,
    })
    tide.announce(
      `Added ${parsed.title}, ${formatDuration(effectiveDuration)}, ${TAG_LABEL[effectiveTag]}${
        parsed.startMin !== null ? `, at ${formatClock(parsed.startMin, "24h")}` : ", to the queue"
      }.`,
    )
    onSelect(id)
    setCommand("")
  }

  return (
    <section
      ref={ref}
      className={cx(styles.panel, styles.queue, className)}
      aria-labelledby="sig-queue-title"
      data-over={releasing ? "" : undefined}
    >
      <div className={styles.panelHead}>
        <h2 id="sig-queue-title" className={styles.panelTitle}>
          <span className={styles.panelIndex}>02</span> Queue
        </h2>
        <p className={styles.panelMeta}>
          <span className={styles.count}>{String(tide.unscheduled.length).padStart(2, "0")}</span> unscheduled
        </p>
        <button type="button" className={styles.keySmall} onClick={onDetailedAdd}>
          <IconPlus size={14} aria-hidden="true" /> Form
        </button>
      </div>

      <form className={styles.cli} onSubmit={submit}>
        <label htmlFor={inputId} className={styles.srOnly}>
          New task command
        </label>
        <div className={styles.cliLine}>
          <span className={styles.prompt} aria-hidden="true">
            &gt;
          </span>
          <input
            id={inputId}
            className={styles.cliInput}
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="Write tests 45m #deep @14:30"
            autoComplete="off"
            spellCheck={false}
            aria-describedby={hintId}
          />
          <button type="submit" className={styles.cliEnter} aria-label="Add task">
            <IconCornerDownLeft size={16} aria-hidden="true" />
          </button>
        </div>
        <p id={hintId} className={styles.cliParse} aria-live="off">
          {command.trim() ? (
            <>
              <span className={styles.parseKey}>parse</span> “{parsed.title || "…"}” ·{" "}
              {formatDurationShort(effectiveDuration)} · {TAG_CODE[effectiveTag]}
              {parsed.startMin !== null ? ` · @${formatClock(parsed.startMin, "24h")}` : " · queue"}
            </>
          ) : (
            <>
              <span className={styles.parseKey}>syntax</span> name · 45m / 1h30 · #deep #meet #admin
              #learn #life · @hh:mm
            </>
          )}
        </p>
        <div className={styles.cliControls}>
          <ToggleGroup
            className={styles.seg}
            value={[tag]}
            onValueChange={(value) => {
              const next = value[0]
              if (next) setTag(next as TagId)
            }}
            aria-label="Tag for new tasks"
          >
            {TAGS.map((t) => (
              <Toggle
                key={t.id}
                value={t.id}
                className={styles.segItem}
                style={tagVar(t.id)}
                aria-label={t.label}
              >
                {TAG_CODE[t.id]}
              </Toggle>
            ))}
          </ToggleGroup>
          <ToggleGroup
            className={styles.seg}
            value={[String(duration)]}
            onValueChange={(value) => {
              const next = value[0]
              if (next) setDuration(Number(next))
            }}
            aria-label="Duration for new tasks"
          >
            {QUICK_DURATIONS.map((d) => (
              <Toggle key={d} value={String(d)} className={styles.segItem} aria-label={formatDuration(d)}>
                {d}
              </Toggle>
            ))}
          </ToggleGroup>
        </div>
      </form>

      <ul className={styles.queueList} aria-label="Unscheduled tasks">
        {tide.unscheduled.map((task) => (
          <li
            key={task.id}
            className={styles.qRow}
            style={tagVar(task.tag)}
            data-selected={selectedId === task.id ? "" : undefined}
            data-dragging={session?.taskId === task.id ? "" : undefined}
            data-done={task.done ? "" : undefined}
            {...drag.getCardPointerProps(task)}
          >
            <button
              type="button"
              className={styles.qGrip}
              aria-label={`Move ${task.title} onto the track`}
              {...drag.getHandleProps(task)}
            >
              <IconGripVertical size={14} aria-hidden="true" />
            </button>
            <Checkbox.Root
              className={styles.check}
              checked={task.done}
              onCheckedChange={() => {
                tide.toggleDone(task.id)
                tide.announce(`${task.title} ${task.done ? "reopened" : "done"}.`)
              }}
              aria-label={`Done: ${task.title}`}
            >
              <Checkbox.Indicator className={styles.checkMark}>
                <IconCheck size={12} stroke={3} aria-hidden="true" />
              </Checkbox.Indicator>
            </Checkbox.Root>
            <button
              type="button"
              className={styles.qMain}
              onClick={() => onSelect(task.id)}
              aria-pressed={selectedId === task.id}
            >
              <span className={styles.qCode}>{TAG_CODE[task.tag]}</span>
              <span className={styles.qTitle}>{task.title}</span>
              <span className={styles.qDur}>{formatDurationShort(task.durationMin)}</span>
            </button>
            <div className={styles.qActions}>
              <button
                type="button"
                className={styles.iconKey}
                onClick={() => {
                  tide.startFocus(task.id)
                  onSelect(task.id)
                  tide.announce(`Focus started on ${task.title}, placed on the track now.`)
                }}
                aria-label={`Start focus on ${task.title}`}
              >
                <IconPlayerPlayFilled size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={styles.iconKey}
                onClick={() => onEdit(task.id)}
                aria-label={`Edit ${task.title}`}
              >
                <IconPencil size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={styles.iconKey}
                data-tone="danger"
                onClick={() => onPurge(task.id)}
                aria-label={`Delete ${task.title}`}
              >
                <IconTrash size={14} aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {tide.unscheduled.length === 0 ? (
        <p className={styles.empty}>Queue empty. Everything is on the tape.</p>
      ) : null}
      <p className={styles.dropHint} aria-hidden="true">
        {releasing ? "Release to unschedule" : "Drop a block here to unschedule"}
      </p>
    </section>
  )
}
