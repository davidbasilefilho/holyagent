"use client"

import { Button } from "@base-ui/react/button"
import {
  IconArrowBarToDown,
  IconArrowBarUp,
  IconArrowsHorizontal,
  IconCheck,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconTrash,
  IconWaveSine,
} from "@tabler/icons-react"

import type { Task } from "../../../lib/tide/data"
import type { Timer } from "../../../lib/tide/store"
import { cx, hm, span } from "./util"

import s from "./shoreline.module.css"

interface StonePanelProps {
  readonly task: Task | null
  readonly timer: Timer | null
  readonly focusedMinutes: number
  /** The start of a keyboard move in progress on this task, shown live. */
  readonly movingStart: number | null
  readonly onStart: (task: Task) => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onDone: (task: Task, done: boolean) => void
  readonly onMove: (task: Task) => void
  readonly onEdit: (task: Task) => void
  readonly onLift: (task: Task) => void
  readonly onRemove: (task: Task) => void
}

/** What the chosen stone holds, and everything that can be done with it. */
export function StonePanel(props: StonePanelProps) {
  const { task, timer, focusedMinutes } = props

  if (!task) {
    return (
      <section className={s.chosen} aria-label="Chosen task">
        <p className={s.chosenHint}>
          Choose a stone to see what it holds. Drag stones along the shore to move them, drag a
          waiting one down to set it at an hour, or choose one and press M to move it with the arrow
          keys.
        </p>
      </section>
    )
  }

  const inFocus = timer?.taskId === task.id
  const running = inFocus && timer?.startedAt !== null
  const when =
    props.movingStart !== null
      ? `Moving to ${span(props.movingStart, task.duration)}`
      : task.start === null
        ? "Waiting above the waterline"
        : span(task.start, task.duration)

  return (
    <section className={s.chosen} aria-labelledby="shore-chosen-title">
      <h2 id="shore-chosen-title" className={cx(s.chosenTitle, task.done && s.chosenTitleDone)}>
        {task.done ? <IconCheck aria-hidden size={18} stroke={2} className={s.doneMark} /> : null}
        {task.title}
      </h2>
      <p className={s.chosenMeta}>
        {when}
        <span aria-hidden> · </span>
        {hm(task.duration)}
        {focusedMinutes >= 1 ? (
          <>
            <span aria-hidden> · </span>
            {`${hm(Math.floor(focusedMinutes))} under water`}
          </>
        ) : null}
        {task.done ? (
          <>
            <span aria-hidden> · </span>
            done
          </>
        ) : null}
      </p>
      <div className={s.actions}>
        {running ? (
          <Button className={s.action} onClick={props.onPause}>
            <IconPlayerPause aria-hidden size={18} stroke={1.6} />
            Pause the tide
          </Button>
        ) : inFocus ? (
          <Button className={s.action} onClick={props.onResume}>
            <IconPlayerPlay aria-hidden size={18} stroke={1.6} />
            Resume the tide
          </Button>
        ) : (
          <Button className={s.action} onClick={() => props.onStart(task)}>
            <IconWaveSine aria-hidden size={18} stroke={1.6} />
            Let the tide rise
          </Button>
        )}
        <Button className={s.action} onClick={() => props.onDone(task, !task.done)}>
          <IconCheck aria-hidden size={18} stroke={1.6} />
          {task.done ? "Not done yet" : "Mark done"}
        </Button>
        <Button className={s.action} onClick={() => props.onMove(task)}>
          {task.start === null ? (
            <IconArrowBarToDown aria-hidden size={18} stroke={1.6} />
          ) : (
            <IconArrowsHorizontal aria-hidden size={18} stroke={1.6} />
          )}
          {task.start === null ? "Set on the shore" : "Move"}
          <kbd className={s.key} aria-hidden>
            M
          </kbd>
        </Button>
        <Button className={s.action} onClick={() => props.onEdit(task)}>
          <IconPencil aria-hidden size={18} stroke={1.6} />
          Edit
        </Button>
        {task.start === null ? null : (
          <Button className={s.action} onClick={() => props.onLift(task)}>
            <IconArrowBarUp aria-hidden size={18} stroke={1.6} />
            Lift above the waterline
          </Button>
        )}
        <Button className={s.action} onClick={() => props.onRemove(task)}>
          <IconTrash aria-hidden size={18} stroke={1.6} />
          Remove
        </Button>
      </div>
    </section>
  )
}
