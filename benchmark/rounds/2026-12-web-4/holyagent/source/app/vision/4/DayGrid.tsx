"use client"

import type { RefObject } from "react"

import { minutesOfDay, useNow } from "../../tide/clock"
import { DAY_END, DAY_START, type Task } from "../../tide/data"
import { formatClock } from "../../tide/time"
import { vars } from "./Block"
import { type BlockControls, TaskBlock } from "./blocks"
import { COLUMNS, ROWS, TILE_COUNT, rangeText, segments, tileAt, tileCount } from "./tiles"
import type { DropTarget } from "./useMover"

import styles from "./mosaic.module.css"

const HOURS = Array.from({ length: ROWS }, (_, row) => DAY_START / 60 + row)
const TILES = Array.from({ length: TILE_COUNT }, (_, index) => index)

/** The present quarter-hour, ringed; drawn only once the clock is known. */
function NowMarker() {
  const now = useNow(30_000)
  if (now === null) return null
  const minutes = minutesOfDay(now)
  if (minutes < DAY_START || minutes >= DAY_END) return null
  const tile = tileAt(minutes)
  return (
    <span
      className={styles.now}
      aria-hidden="true"
      style={vars({ "--row": Math.floor(tile / COLUMNS), "--col": tile % COLUMNS })}
    />
  )
}

/** "Now 14:05" beside the grid heading; its space is reserved so nothing shifts when it appears. */
function NowLabel() {
  const now = useNow(30_000)
  return (
    <p className={styles.nowLabel}>
      {now === null ? "\u00A0" : `Now ${formatClock(minutesOfDay(now))}`}
    </p>
  )
}

interface PreviewProps {
  readonly task: Task
  readonly target: DropTarget
}

/** Where a moving block will land: dashed tiles, flagged when they would overlap another block. */
function LandingPreview({ task, target }: PreviewProps) {
  if (target.kind !== "grid") return null
  const runs = segments(tileAt(target.start), tileCount(task.minutes))
  const clash = target.clash
  return (
    <span
      className={`${styles.preview} ${styles[task.kind]}`}
      data-clash={clash === null ? undefined : ""}
      aria-hidden="true"
    >
      {runs.map((seg, index) => (
        <span
          key={index}
          className={styles.previewSeg}
          style={vars({ "--row": seg.row, "--col": seg.col, "--span": seg.span })}
        >
          {index === 0 ? (
            <span className={styles.previewChip}>
              {clash === null ? rangeText(target.start, task.minutes) : `Overlaps ${clash.title}`}
            </span>
          ) : null}
        </span>
      ))}
    </span>
  )
}

interface DayGridProps {
  readonly scheduled: readonly Task[]
  readonly controls: BlockControls
  readonly gridRef: RefObject<HTMLDivElement | null>
  readonly moving: Task | null
}

/** Today as squared paper: sixteen hour rows of four quarter-hour tiles, blocks laid in. */
export function DayGrid({ scheduled, controls, gridRef, moving }: DayGridProps) {
  const target = controls.move?.target ?? null
  return (
    <section className={styles.dayCol} aria-labelledby="mosaic-day-heading">
      <div className={styles.colHead}>
        <h2 id="mosaic-day-heading" className={styles.colTitle}>
          Today
        </h2>
        <NowLabel />
      </div>
      <p className={styles.srOnly}>
        Sixteen hour rows from 7:00 to 23:00, four quarter-hour tiles in each. Blocks are listed in
        order of their start.
      </p>
      <div className={styles.dayWrap}>
        <ol className={styles.hours} aria-hidden="true">
          {HOURS.map((hour) => (
            <li key={hour}>{formatClock(hour * 60)}</li>
          ))}
        </ol>
        <div
          ref={gridRef}
          className={styles.grid}
          data-target={target?.kind === "grid" ? "" : undefined}
        >
          <span className={styles.tiles} aria-hidden="true">
            {TILES.map((tile) => (
              <span key={tile} className={styles.tile} data-tile="" />
            ))}
          </span>
          {scheduled.map((task) => (
            <TaskBlock key={task.id} task={task} controls={controls} placement="grid" />
          ))}
          {moving !== null && target !== null ? (
            <LandingPreview task={moving} target={target} />
          ) : null}
          <NowMarker />
        </div>
      </div>
    </section>
  )
}
