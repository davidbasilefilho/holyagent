"use client"

import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCheck,
  IconLayoutGridAdd,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconRotate,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { QUARTER, type Task } from "../../../lib/tide/data"
import { durationShort } from "../../../lib/tide/format"
import { focusedMs, type Timer } from "../../../lib/tide/store"
import { capital, hueIndex, hueStyle, ofWords, span, taskTiles, TILE_MS } from "./model"
import s from "./mosaic.module.css"
import { Tiles } from "./Tiles"

export interface CardActions {
  readonly start: (task: Task) => void
  readonly pause: () => void
  readonly resume: () => void
  readonly move: (task: Task) => void
  readonly edit: (task: Task) => void
  readonly done: (task: Task, done: boolean) => void
  readonly toTray: (task: Task) => void
  readonly lay: (task: Task) => void
  readonly remove: (task: Task) => void
}

/** The selected block, with everything you can do to it. */
export function Card({
  task,
  timer,
  now,
  open,
  actions,
  onClose,
}: {
  readonly task: Task | null
  readonly timer: Timer | null
  readonly now: number | null
  readonly open: boolean
  readonly actions: CardActions
  readonly onClose: () => void
}) {
  if (!task) {
    return (
      <section className={s.card} aria-labelledby="mosaic-card-empty" data-empty="">
        <h2 id="mosaic-card-empty" className={s.cardTitle}>
          Pick a block
        </h2>
        <ul className={s.howTo}>
          <li>
            <b>Drag</b> a block from the tray onto the grid. It lands where its first tile sits.
          </li>
          <li>
            <b>Enter</b> picks a focused block up. Left and right move it a quarter-hour, up and
            down an hour. Enter lays it, Escape puts it back.
          </li>
          <li>
            <b>Select</b> a block to start focus, change it or take it off the grid.
          </li>
        </ul>
      </section>
    )
  }
  const run = taskTiles(task, timer, now)
  const inFocus = timer?.taskId === task.id
  const running = inFocus && timer.startedAt !== null
  const status = task.done
    ? `Done, with ${ofWords(run.focused, run.total)} tiles focused.`
    : running
      ? `In focus, ${ofWords(run.left, run.total)} tiles left.`
      : inFocus
        ? `Paused, ${ofWords(run.left, run.total)} tiles left.`
        : `${capital(ofWords(run.focused, run.total))} tiles focused.`

  return (
    <section
      className={s.card}
      aria-labelledby="mosaic-card-title"
      data-open={open ? "" : undefined}
      style={hueStyle(hueIndex(task.id))}
    >
      <div className={s.cardHead}>
        <h2 id="mosaic-card-title" className={s.cardTitle}>
          {task.title}
        </h2>
        <button
          type="button"
          className={s.iconButton}
          data-only="phone"
          onClick={onClose}
          aria-label="Close the block card"
        >
          <IconX size={20} stroke={3} aria-hidden="true" />
        </button>
      </div>
      <p className={s.cardWhen}>
        {task.start === null ? "In the tray" : span(task.start, task.duration)}
        <span aria-hidden="true"> · </span>
        {durationShort(task.duration)}
      </p>
      <div className={s.cardTiles}>
        <Tiles run={run} hue={hueIndex(task.id)} done={task.done} />
      </div>
      <p className={s.cardStatus}>{status}</p>

      <div className={s.cardActions}>
        {running ? (
          <button
            type="button"
            className={s.button}
            data-tone="hue"
            data-wide=""
            onClick={actions.pause}
          >
            <IconPlayerPause size={18} stroke={3} aria-hidden="true" />
            Pause focus
          </button>
        ) : inFocus ? (
          <button
            type="button"
            className={s.button}
            data-tone="hue"
            data-wide=""
            onClick={actions.resume}
          >
            <IconPlayerPlay size={18} stroke={3} aria-hidden="true" />
            Resume focus
          </button>
        ) : (
          <button
            type="button"
            className={s.button}
            data-tone="hue"
            data-wide=""
            onClick={() => actions.start(task)}
          >
            <IconPlayerPlay size={18} stroke={3} aria-hidden="true" />
            {task.done ? "Reopen and focus" : "Start focus"}
          </button>
        )}
        <button
          type="button"
          className={s.button}
          onClick={() => actions.move(task)}
          aria-describedby="mosaic-keys"
        >
          <IconArrowsMove size={18} stroke={2.6} aria-hidden="true" />
          {task.start === null ? "Place" : "Move"}
        </button>
        <button type="button" className={s.button} onClick={() => actions.edit(task)}>
          <IconPencil size={18} stroke={2.6} aria-hidden="true" />
          Edit
        </button>
        {task.done ? (
          <button type="button" className={s.button} onClick={() => actions.done(task, false)}>
            <IconRotate size={18} stroke={2.6} aria-hidden="true" />
            Reopen
          </button>
        ) : (
          <button type="button" className={s.button} onClick={() => actions.done(task, true)}>
            <IconCheck size={18} stroke={3} aria-hidden="true" />
            Mark done
          </button>
        )}
        {task.start === null ? (
          <button type="button" className={s.button} onClick={() => actions.lay(task)}>
            <IconLayoutGridAdd size={18} stroke={2.6} aria-hidden="true" />
            Lay in grid
          </button>
        ) : (
          <button type="button" className={s.button} onClick={() => actions.toTray(task)}>
            <IconArrowBackUp size={18} stroke={2.6} aria-hidden="true" />
            To tray
          </button>
        )}
        <button
          type="button"
          className={s.button}
          data-tone="danger"
          onClick={() => actions.remove(task)}
        >
          <IconTrash size={18} stroke={2.6} aria-hidden="true" />
          Remove
        </button>
      </div>
    </section>
  )
}

/** What each tile pattern means, so the grid reads without colour. */
export function Legend() {
  const sample = hueStyle(3)
  const level = { ...sample, "--level": 0.55 } as CSSProperties
  return (
    <section className={s.legend} aria-labelledby="mosaic-legend-title">
      <h2 id="mosaic-legend-title" className={s.sectionTitle}>
        Reading the tiles
      </h2>
      <ul className={s.legendList}>
        <li>
          <span className={s.tile} data-kind="focused" style={sample} aria-hidden="true" />
          Solid, focused
        </li>
        <li>
          <span className={s.tile} data-kind="progress" style={level} aria-hidden="true">
            <span className={s.fill} />
          </span>
          Rising, in focus
        </li>
        <li>
          <span className={s.tile} data-kind="planned" style={sample} aria-hidden="true" />
          Hatched, planned
        </li>
        <li>
          <span className={s.cell} aria-hidden="true" />
          Outline, free
        </li>
        <li>
          <span className={s.legendTick} aria-hidden="true">
            <IconCheck size={12} stroke={3.5} />
          </span>
          Tick, done
        </li>
        <li>
          <span className={s.legendNow} aria-hidden="true" />
          Heavy frame, now
        </li>
      </ul>
    </section>
  )
}

/** Today's count: tiles focused against tiles planned, blocks done. */
export function Tally({
  tasks,
  timer,
  now,
}: {
  readonly tasks: readonly Task[] | null
  readonly timer: Timer | null
  readonly now: number | null
}) {
  const scheduled = (tasks ?? []).filter((task) => task.start !== null)
  const planned = scheduled.reduce((sum, task) => sum + task.duration / QUARTER, 0)
  const focused = Math.floor(
    scheduled.reduce((sum, task) => sum + (now === null ? task.focusedMs : focusedMs(task, timer, now)), 0) /
      TILE_MS,
  )
  const done = scheduled.filter((task) => task.done).length
  return (
    <section className={s.tally} aria-labelledby="mosaic-tally-title">
      <h2 id="mosaic-tally-title" className={s.sectionTitle}>
        So far today
      </h2>
      {tasks ? (
        <>
          <p className={s.tallyBig}>
            {focused} <span>of</span> {planned}
          </p>
          <p className={s.tallyText}>
            tiles focused, {durationShort(focused * QUARTER)} of {durationShort(planned * QUARTER)}
          </p>
          <p className={s.tallyText}>
            {capital(ofWords(done, scheduled.length))} blocks done
          </p>
        </>
      ) : (
        <p className={s.tallyBig}>&nbsp;</p>
      )}
    </section>
  )
}
