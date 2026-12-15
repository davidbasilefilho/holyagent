"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { IconArrowBackUp, IconCheck, IconGripVertical, IconPlayerPlayFilled, IconPlus } from "@tabler/icons-react"
import { type FormEvent, useEffect, useRef, useState } from "react"

import {
  DAY_END,
  DAY_START,
  type DropTarget,
  type Task,
  formatClock,
  formatDuration,
  formatDurationShort,
  formatSpan,
  minuteOfDay,
  useScheduleDrag,
  useTide,
} from "../../../lib/tide"
import s from "./poster.module.css"
import { HOURS, TAG_CLASS, TAG_CODE, cx } from "./shared"
import { HourRows } from "./timeline"

interface DayProps {
  readonly now: number | null
  readonly onEdit: (id: string) => void
  readonly onNew: () => void
}

/** DAY: the hour rows on the left, the stack of unscheduled tasks on the right. */
export function Day({ now, onEdit, onNew }: DayProps) {
  const tide = useTide()
  const rowsRef = useRef<HTMLOListElement>(null)
  const stackRef = useRef<HTMLElement>(null)
  const mainRef = useRef<HTMLElement>(null)

  // Open the day at the current hour.
  useEffect(() => {
    const main = mainRef.current
    if (!main) return
    const hour = Math.floor(minuteOfDay(Date.now()) / 60)
    const row = main.querySelector<HTMLElement>(`[data-hour="${Math.max(DAY_START / 60, hour - 1)}"]`)
    if (row) main.scrollTop += row.getBoundingClientRect().top - main.getBoundingClientRect().top - 24
  }, [])

  const scheduler = useScheduleDrag({
    getScrollContainer: () => mainRef.current,
    resolveTarget(x, y): DropTarget {
      const stack = stackRef.current?.getBoundingClientRect()
      if (stack && x >= stack.left && x <= stack.right && y >= stack.top && y <= stack.bottom) {
        return { kind: "tray" }
      }
      const rows = rowsRef.current
      const track = rows?.querySelector<HTMLElement>("[data-track]")
      if (!rows || !track) return null
      const box = rows.getBoundingClientRect()
      const lane = track.getBoundingClientRect()
      if (y < box.top - 24 || y > box.bottom + 24 || x < box.left - 24 || x > box.right + 24) return null
      const rowHeight = box.height / HOURS.length
      const index = Math.min(HOURS.length - 1, Math.max(0, Math.floor((y - box.top) / rowHeight)))
      const fraction = Math.min(1, Math.max(0, (x - lane.left) / lane.width))
      const minute = DAY_START + index * 60 + fraction * 60
      return { kind: "timeline", minute: Math.min(minute, DAY_END) }
    },
  })

  const drag = scheduler.drag
  const dragged = drag ? tide.getTask(drag.taskId) : undefined
  const overStack = drag?.target?.kind === "tray" && dragged?.startMin !== null

  return (
    <div className={s.day}>
      <section ref={mainRef} className={s.dayMain} aria-labelledby="poster-day-title">
        <div className={s.sectionHead}>
          <h2 id="poster-day-title" className={s.sectionTitle}>
            Today
          </h2>
          <p className={s.sectionMeta}>
            {tide.scheduled.length} on the clock ·{" "}
            {formatDurationShort(tide.scheduled.reduce((sum, t) => sum + t.durationMin, 0))} planned
          </p>
        </div>
        <div className={s.ruler} aria-hidden="true">
          <span />
          <span className={s.rulerTicks}>
            <span>:00</span>
            <span>:15</span>
            <span>:30</span>
            <span>:45</span>
          </span>
        </div>
        <HourRows
          hours={HOURS}
          now={now}
          scheduler={scheduler}
          onEdit={onEdit}
          rowsRef={rowsRef}
          label="Today, hour by hour from 6 AM to midnight"
        />
      </section>

      <section
        ref={stackRef}
        className={cx(s.stack, overStack && s.stackOver)}
        aria-labelledby="poster-stack-title"
      >
        <div className={s.stackHead}>
          <h2 id="poster-stack-title" className={s.stackTitle}>
            Stack <span className={s.stackCount}>{tide.unscheduled.length}</span>
          </h2>
          <button type="button" className={s.newBtn} onClick={onNew}>
            <IconPlus size={18} stroke={3} aria-hidden="true" />
            New
          </button>
        </div>
        <QuickAdd />
        <p className={s.stackHint}>Drag onto an hour, or focus a grip and press Space.</p>
        {overStack ? (
          <p className={s.stackDrop} aria-hidden="true">
            <IconArrowBackUp size={18} stroke={3} /> Drop to unschedule
          </p>
        ) : null}
        <ul className={s.stackList}>
          {tide.unscheduled.map((task, i) => (
            <StackCard
              key={task.id}
              task={task}
              index={i}
              onEdit={onEdit}
              scheduler={scheduler}
              lifted={drag?.taskId === task.id}
            />
          ))}
          {tide.unscheduled.length === 0 ? (
            <li className={s.stackEmpty}>Stack clear. Everything has a time.</li>
          ) : null}
        </ul>
      </section>

      {drag?.mode === "pointer" && dragged ? (
        <div ref={scheduler.ghostRef} className={s.ghostWrap} aria-hidden="true">
          <div className={cx(s.ghost, TAG_CLASS[dragged.tag])}>
            <span className={s.ghostName}>{dragged.title}</span>
            <span className={s.ghostTime}>
              {drag.target?.kind === "timeline"
                ? formatSpan(drag.target.minute, drag.target.minute + dragged.durationMin)
                : drag.target?.kind === "tray"
                  ? "Unschedule"
                  : formatDuration(dragged.durationMin)}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function QuickAdd() {
  const tide = useTide()
  const [title, setTitle] = useState("")
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim()) return
    tide.addTask({ title, durationMin: 30, tag: "deep" })
    tide.announce(`${title.trim()} added to the stack.`)
    setTitle("")
  }
  return (
    <form className={s.quick} onSubmit={submit}>
      <label htmlFor="poster-quick" className={s.srOnly}>
        Quick add a 30 minute task
      </label>
      <input
        id="poster-quick"
        className={s.quickInput}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Add to stack…"
        autoComplete="off"
      />
      <button type="submit" className={s.quickBtn} aria-label="Add to stack" disabled={!title.trim()}>
        <IconPlus size={20} stroke={3} aria-hidden="true" />
      </button>
    </form>
  )
}

function StackCard({
  task,
  index,
  onEdit,
  scheduler,
  lifted,
}: {
  readonly task: Task
  readonly index: number
  readonly onEdit: (id: string) => void
  readonly scheduler: ReturnType<typeof useScheduleDrag>
  readonly lifted: boolean
}) {
  const tide = useTide()
  return (
    <li className={cx(s.card, lifted && s.cardLifted, task.done && s.cardDone)}>
      <button type="button" className={s.cardGrip} aria-label={`Move ${task.title}`} {...scheduler.getHandleProps(task)}>
        <IconGripVertical size={20} stroke={2.5} aria-hidden="true" />
      </button>
      <span className={cx(s.cardTag, TAG_CLASS[task.tag])} aria-hidden="true">
        {String(index + 1).padStart(2, "0")}
      </span>
      <button
        type="button"
        className={s.cardBody}
        onClick={() => onEdit(task.id)}
        aria-label={`Edit ${task.title}, ${formatDuration(task.durationMin)}${task.done ? ", done" : ""}`}
        {...scheduler.getCardPointerProps(task)}
      >
        <span className={s.cardName}>{task.title}</span>
        <span className={s.cardMeta}>
          {TAG_CODE[task.tag]} · {formatDurationShort(task.durationMin)}
        </span>
      </button>
      <span className={s.cardTools}>
        {!task.done ? (
          <button
            type="button"
            className={s.barTool}
            aria-label={`Start focus on ${task.title} now`}
            onClick={() => {
              tide.startFocus(task.id)
              tide.announce(`Focus started on ${task.title}. It is on the timeline at ${formatClock(minuteOfDay(Date.now()))}.`)
            }}
          >
            <IconPlayerPlayFilled size={14} aria-hidden="true" />
          </button>
        ) : null}
        <Checkbox.Root
          className={s.check}
          checked={task.done}
          onCheckedChange={() => {
            tide.toggleDone(task.id)
            tide.announce(`${task.title} marked ${task.done ? "not done" : "done"}.`)
          }}
          aria-label={`Done: ${task.title}`}
        >
          <Checkbox.Indicator className={s.checkMark}>
            <IconCheck size={14} stroke={3.5} aria-hidden="true" />
          </Checkbox.Indicator>
        </Checkbox.Root>
      </span>
    </li>
  )
}
