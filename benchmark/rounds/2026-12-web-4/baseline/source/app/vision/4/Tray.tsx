"use client"

import { IconPlus } from "@tabler/icons-react"
import type { FocusEvent, KeyboardEvent, RefObject } from "react"

import type { Task } from "../../../lib/tide/data"
import { durationShort, numberWord } from "../../../lib/tide/format"
import type { Timer } from "../../../lib/tide/store"
import { blockLabel, grab, type DragBind } from "./DayGrid"
import { capital, hueIndex, taskTiles } from "./model"
import s from "./mosaic.module.css"
import { Tiles } from "./Tiles"

interface TrayProps {
  readonly ready: boolean
  readonly tasks: readonly Task[]
  readonly timer: Timer | null
  readonly now: number | null
  readonly selectedId: string | null
  readonly movingId: string | null
  readonly draggingId: string | null
  readonly dropping: boolean
  readonly keysId: string
  readonly trayRef: RefObject<HTMLElement | null>
  readonly bind: (payload: { id: string }) => DragBind
  readonly onAdd: () => void
  readonly onSelect: (task: Task) => void
  readonly onFocusSelect: (task: Task) => void
  readonly onKey: (event: KeyboardEvent<HTMLElement>, task: Task) => void
  readonly onBlur: (event: FocusEvent<HTMLElement>, task: Task) => void
}

/** The tasks still waiting for a time, as blocks already cut to their size. */
export function Tray(props: TrayProps) {
  const { tasks } = props
  return (
    <section
      ref={props.trayRef}
      className={s.tray}
      aria-labelledby="mosaic-tray-title"
      data-dropping={props.dropping ? "" : undefined}
    >
      <div className={s.trayHead}>
        <div>
          <h2 id="mosaic-tray-title" className={s.sectionTitle}>
            Tray
          </h2>
          <p className={s.trayCount}>
            {props.ready
              ? tasks.length === 0
                ? "Nothing waiting"
                : `${capital(numberWord(tasks.length))} waiting for a time`
              : "\u00a0"}
          </p>
        </div>
        <button
          type="button"
          className={s.button}
          data-tone="ink"
          data-focus-key="new"
          onClick={props.onAdd}
          disabled={!props.ready}
        >
          <IconPlus size={18} stroke={3} aria-hidden="true" />
          New block
        </button>
      </div>

      {tasks.length > 0 ? (
        <ul className={s.trayList}>
          {tasks.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                className={s.trayItem}
                data-focus-key={`tray-${task.id}`}
                data-selected={props.selectedId === task.id ? "" : undefined}
                data-moving={
                  props.movingId === task.id || props.draggingId === task.id ? "" : undefined
                }
                aria-label={blockLabel(task, props.timer, props.now)}
                aria-describedby={props.keysId}
                {...grab(props.bind({ id: task.id }))}
                onClick={() => props.onSelect(task)}
                onFocus={() => props.onFocusSelect(task)}
                onKeyDown={(event) => props.onKey(event, task)}
                onBlur={(event) => props.onBlur(event, task)}
              >
                <Tiles
                  run={taskTiles(task, props.timer, props.now)}
                  hue={hueIndex(task.id)}
                  done={task.done}
                />
                <span className={s.trayText}>
                  <span className={s.trayTitle}>{task.title}</span>
                  <span className={s.trayMeta}>{durationShort(task.duration)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : props.ready ? (
        <p className={s.trayEmpty}>
          Every block is laid. Add a new one, or drag a block back here from the grid.
        </p>
      ) : null}
      <p className={s.dropHint} aria-hidden="true">
        Drop here to take it off the grid
      </p>
    </section>
  )
}
