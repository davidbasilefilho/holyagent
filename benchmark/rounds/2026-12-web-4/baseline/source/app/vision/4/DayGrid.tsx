"use client"

import { IconCheck } from "@tabler/icons-react"
import { Toggle } from "@base-ui/react/toggle"
import {
  useEffect,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from "react"

import { QUARTER, type Task } from "../../../lib/tide/data"
import { clock24, durationShort } from "../../../lib/tide/format"
import type { Timer } from "../../../lib/tide/store"
import {
  hueIndex,
  hueStyle,
  labelSegment,
  ofWords,
  segments,
  span,
  taskTiles,
  tilesWord,
} from "./model"
import { fitLabel } from "./fit"
import s from "./mosaic.module.css"

interface Metrics {
  /** One tile's width in pixels. */
  readonly tile: number
  readonly gap: number
  /** The label's CSS font shorthand and its side padding. */
  readonly font: string
  readonly inset: number
}

export interface Anim {
  readonly n: number
  readonly kind: "pop" | "ripple"
}

export interface DragBind {
  onPointerDown(event: PointerEvent<HTMLElement>): void
  onPointerMove(event: PointerEvent<HTMLElement>): void
  onPointerUp(event: PointerEvent<HTMLElement>): void
  onPointerCancel(event: PointerEvent<HTMLElement>): void
  onClickCapture(event: MouseEvent<HTMLElement>): void
}

interface DayGridProps {
  readonly ready: boolean
  readonly range: { from: number; to: number }
  readonly tasks: readonly Task[]
  readonly timer: Timer | null
  readonly now: number | null
  readonly nowMinute: number | null
  readonly selectedId: string | null
  readonly movingId: string | null
  readonly preview: { task: Task; start: number } | null
  readonly anims: Readonly<Record<string, Anim>>
  readonly entered: boolean
  readonly wholeDay: boolean
  readonly keysId: string
  readonly gridRef: RefObject<HTMLFieldSetElement | null>
  readonly bind: (payload: { id: string }) => DragBind
  readonly onWholeDay: (value: boolean) => void
  readonly onSelect: (task: Task) => void
  readonly onFocusSelect: (task: Task) => void
  readonly onKey: (event: KeyboardEvent<HTMLElement>, task: Task) => void
  readonly onBlur: (event: FocusEvent<HTMLElement>, task: Task) => void
}

const pad = (hour: number) => String(hour).padStart(2, "0")

/**
 * The shared drag binding, with the pointer captured from the first press so a quick flick off a
 * small tile still drags instead of slipping away before the drag threshold.
 */
export function grab(bind: DragBind): DragBind {
  return {
    ...bind,
    onPointerDown(event) {
      bind.onPointerDown(event)
      if (event.button === 0 && event.isPrimary) {
        event.currentTarget.setPointerCapture(event.pointerId)
      }
    },
  }
}

/** Where a tile sits in the CSS grid. */
function place(tile: number, length = 1): CSSProperties {
  return { gridRow: Math.floor(tile / 4) + 1, gridColumn: `${(tile % 4) + 1} / span ${length}` }
}

/** What a screen reader hears for a block. */
export function blockLabel(task: Task, timer: Timer | null, now: number | null): string {
  const run = taskTiles(task, timer, now)
  const when = task.start === null ? "in the tray" : span(task.start, task.duration)
  const state = task.done
    ? "done"
    : timer?.taskId === task.id
      ? timer.startedAt === null
        ? "focus paused"
        : "in focus"
      : null
  return [
    task.title,
    when,
    `${tilesWord(run.total)}, ${ofWords(run.focused, run.total)} focused`,
    state,
  ]
    .filter(Boolean)
    .join(", ")
}

/** Today as squared paper: rows of one hour, four quarter-hour tiles each, blocks laid in. */
export function DayGrid(props: DayGridProps) {
  const { range, tasks, timer, now, nowMinute, preview, gridRef } = props
  const rows = range.to - range.from
  const origin = range.from * 60
  const tileOf = (minute: number) => Math.floor((minute - origin) / QUARTER)
  const nowTile =
    nowMinute !== null && nowMinute >= origin && nowMinute < range.to * 60
      ? tileOf(nowMinute)
      : null
  const cells = Array.from({ length: rows * 4 }, (_, index) => index)
  const hours = Array.from({ length: rows }, (_, index) => range.from + index)
  const scheduled = tasks.filter((task) => task.start !== null)

  // The real size of a tile and the label font, so each label can be fitted to its run.
  const [metrics, setMetrics] = useState<Metrics | null>(null)
  useEffect(() => {
    const grid = gridRef.current
    if (!grid) return
    let live = true
    const measure = () => {
      const probe = grid.querySelector<HTMLElement>("[data-label-probe]")
      if (!live || !probe) return
      const gap = Number.parseFloat(getComputedStyle(grid).columnGap) || 0
      const tile = (grid.clientWidth - 3 * gap) / 4
      const style = getComputedStyle(probe)
      const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
      const inset = Number.parseFloat(style.paddingLeft) || 0
      setMetrics((current) =>
        current &&
        current.tile === tile &&
        current.gap === gap &&
        current.font === font &&
        current.inset === inset
          ? current
          : { tile, gap, font, inset },
      )
    }
    measure()
    void document.fonts.ready.then(measure)
    const observer = new ResizeObserver(measure)
    observer.observe(grid)
    return () => {
      live = false
      observer.disconnect()
    }
  }, [gridRef])

  /** The title cut at a word to fit a run of `length` tiles; the full title before measuring. */
  const labelFor = (title: string, length: number) => {
    if (!metrics) return title
    // Room inside the run, less the padding and the keyline drawn around each letter.
    const room = length * metrics.tile + (length - 1) * metrics.gap - 2 * metrics.inset - 6
    return fitLabel(title, room, metrics.font)
  }

  return (
    <div className={s.gridArea} style={{ "--rows": rows } as CSSProperties}>
      <div className={s.gridHead}>
        <h2 className={s.gridTitle}>
          {pad(range.from)} to {pad(range.to)}
        </h2>
        <Toggle
          className={s.chip}
          pressed={props.wholeDay}
          onPressedChange={(pressed) => props.onWholeDay(pressed)}
          disabled={!props.ready}
        >
          Whole day
        </Toggle>
      </div>
      <div className={s.quarters} aria-hidden="true">
        <span>:00</span>
        <span>:15</span>
        <span>:30</span>
        <span>:45</span>
      </div>
      <div className={s.gridBody}>
        <ol className={s.hours} aria-hidden="true">
          {hours.map((hour) => (
            <li key={hour}>{pad(hour)}</li>
          ))}
        </ol>
        <fieldset
          ref={gridRef}
          className={s.grid}
          aria-label={`Today's grid, ${pad(range.from)}:00 to ${pad(range.to)}:00, one row per hour, four quarter-hour tiles a row`}
          aria-describedby={props.keysId}
        >
          <span aria-hidden="true" className={`${s.blockButton} ${s.labelProbe}`} data-label-probe="">
            Mosaic
          </span>
          {cells.map((cell) => (
            <span
              key={cell}
              aria-hidden="true"
              className={s.cell}
              data-past={nowTile !== null && cell < nowTile ? "" : undefined}
              style={place(cell)}
            />
          ))}

          {scheduled.map((task, order) => {
            const first = tileOf(task.start ?? 0)
            const run = taskTiles(task, timer, now)
            const pieces = segments(first, run.total)
            const labelAt = labelSegment(pieces)
            const anim = props.anims[task.id]
            const running = timer?.taskId === task.id
            const style = {
              ...hueStyle(hueIndex(task.id)),
              "--d": props.entered || anim ? "0ms" : `${order * 70 + 120}ms`,
            } as CSSProperties
            return (
              <div
                key={task.id}
                className={s.block}
                style={style}
                data-anim={anim?.kind ?? "pop"}
                data-selected={props.selectedId === task.id ? "" : undefined}
                data-moving={props.movingId === task.id ? "" : undefined}
                data-done={task.done ? "" : undefined}
                data-running={running ? "" : undefined}
              >
                {run.kinds.map((kind, index) => (
                  <span
                    key={`${index}-${anim?.n ?? 0}`}
                    aria-hidden="true"
                    className={s.tile}
                    data-kind={kind}
                    style={
                      {
                        ...place(first + index),
                        "--i": index,
                        "--level": kind === "progress" ? run.level : 0,
                      } as CSSProperties
                    }
                  >
                    <span className={s.fill} />
                  </span>
                ))}
                {task.done ? (
                  <span
                    aria-hidden="true"
                    className={s.tick}
                    style={place(first + run.total - 1)}
                  >
                    <IconCheck size={14} stroke={3.5} />
                  </span>
                ) : null}
                {pieces.map((piece, index) =>
                  piece.length > 1 ? (
                    <span
                      key={`bridge-${index}`}
                      aria-hidden="true"
                      className={s.bridge}
                      style={{
                        gridRow: piece.row + 1,
                        gridColumn: `${piece.col + 1} / span ${piece.length}`,
                      }}
                    />
                  ) : null,
                )}
                {pieces.map((piece, index) => {
                  const where: CSSProperties = {
                    gridRow: piece.row + 1,
                    gridColumn: `${piece.col + 1} / span ${piece.length}`,
                  }
                  if (index === labelAt) {
                    return (
                      <button
                        key="label"
                        type="button"
                        className={s.blockButton}
                        style={where}
                        data-focus-key={`grid-${task.id}`}
                        aria-label={blockLabel(task, timer, now)}
                        title={task.title}
                        aria-describedby={props.keysId}
                        {...grab(props.bind({ id: task.id }))}
                        onClick={() => props.onSelect(task)}
                        onFocus={() => props.onFocusSelect(task)}
                        onKeyDown={(event) => props.onKey(event, task)}
                        onBlur={(event) => props.onBlur(event, task)}
                      >
                        <span className={s.blockLabel} aria-hidden="true">
                          {labelFor(task.title, piece.length)}
                        </span>
                      </button>
                    )
                  }
                  return (
                    <span
                      key={`hit-${index}`}
                      aria-hidden="true"
                      className={s.blockHit}
                      style={where}
                      {...grab(props.bind({ id: task.id }))}
                      onClick={() => props.onSelect(task)}
                    />
                  )
                })}
              </div>
            )
          })}

          {preview ? (
            <div
              className={s.preview}
              style={hueStyle(hueIndex(preview.task.id))}
              aria-hidden="true"
            >
              {Array.from({ length: preview.task.duration / QUARTER }, (_, index) => (
                <span
                  key={index}
                  className={s.previewTile}
                  style={place(tileOf(preview.start) + index)}
                />
              ))}
              <span
                className={s.pill}
                data-tone="preview"
                style={{ "--row": Math.floor(tileOf(preview.start) / 4) } as CSSProperties}
              >
                {clock24(preview.start)}
                <small>{durationShort(preview.task.duration)}</small>
              </span>
            </div>
          ) : null}

          {nowTile !== null && nowMinute !== null ? (
            <>
              <span aria-hidden="true" className={s.nowFrame} data-now-frame="" style={place(nowTile)} />
              {preview ? null : (
                <span
                  className={s.pill}
                  data-tone="now"
                  style={{ "--row": Math.floor(nowTile / 4) } as CSSProperties}
                >
                  <span className="sr-only">Now, </span>
                  {clock24(Math.floor(nowMinute))}
                </span>
              )}
            </>
          ) : null}
        </fieldset>
      </div>
    </div>
  )
}
