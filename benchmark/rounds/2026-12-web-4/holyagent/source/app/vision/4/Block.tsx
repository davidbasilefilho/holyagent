"use client"

import {
  IconBrain,
  IconCheck,
  IconHeart,
  IconInbox,
  IconRun,
  IconShoppingBag,
  IconUsers,
  type Icon,
} from "@tabler/icons-react"
import type { CSSProperties } from "react"

import { useNow } from "../../tide/clock"
import type { Task, TaskKind } from "../../tide/data"
import { spentMs, type Focus } from "../../tide/store"
import { type Segment, tileCount, tileFill } from "./tiles"

import styles from "./mosaic.module.css"

export const KIND_ICON: Record<TaskKind, Icon> = {
  deep: IconBrain,
  admin: IconInbox,
  meeting: IconUsers,
  personal: IconHeart,
  errand: IconShoppingBag,
  health: IconRun,
}

/** CSS custom properties for inline styles. */
export function vars(values: Record<string, string | number>): CSSProperties {
  return values as CSSProperties
}

interface BodyProps {
  readonly task: Task
  /** Runs of the block, with rows counted from the block's own first row. */
  readonly segs: readonly Segment[]
  readonly spentMinutes: number
  /** Whether a focus session is on this task, so its next tile shows as the one in progress. */
  readonly running: boolean
}

/** The label goes in the first run wide enough to hold words; a lone tile shows only its icon. */
function labelRun(segs: readonly Segment[]): number {
  return segs.findIndex((seg) => seg.span >= 2)
}

/** The tiles of one task: solid where focused, rising where in progress, hatched where planned. */
export function BlockBody({ task, segs, spentMinutes, running }: BodyProps) {
  const KindIcon = KIND_ICON[task.kind]
  const count = tileCount(task.minutes)
  let current = -1
  if (running) {
    for (let index = 0; index < count; index += 1) {
      if (tileFill(task.minutes, spentMinutes, index) < 1) {
        current = index
        break
      }
    }
  }
  const labelAt = labelRun(segs)
  return (
    <span className={styles.body} data-body="">
      {segs.map((seg, runIndex) => (
        <span
          key={seg.offset}
          className={styles.seg}
          data-seg=""
          style={vars({ "--row": seg.row, "--col": seg.col, "--span": seg.span })}
        >
          {Array.from({ length: seg.span }, (_, i) => {
            const index = seg.offset + i
            const fill = tileFill(task.minutes, spentMinutes, index)
            const state = fill >= 1 ? "solid" : fill > 0 || index === current ? "current" : "hatch"
            return (
              <span
                key={index}
                className={styles.cell}
                data-cell=""
                data-k={index}
                data-state={state}
                data-first={i === 0 ? "" : undefined}
                data-last={i === seg.span - 1 ? "" : undefined}
              >
                {state === "current" ? (
                  <span className={styles.rise} style={vars({ "--f": fill })} />
                ) : null}
              </span>
            )
          })}
          {runIndex === labelAt ? (
            <span className={styles.chip} data-chip="">
              {task.done ? (
                <IconCheck aria-hidden="true" size={14} stroke={3} />
              ) : (
                <KindIcon aria-hidden="true" size={14} stroke={2.25} />
              )}
              <span className={styles.chipText}>{task.title}</span>
            </span>
          ) : null}
          {labelAt === -1 && runIndex === 0 ? (
            <span className={styles.chip} data-chip="" data-icon-only="">
              {task.done ? (
                <IconCheck aria-hidden="true" size={14} stroke={3} />
              ) : (
                <KindIcon aria-hidden="true" size={14} stroke={2.25} />
              )}
            </span>
          ) : null}
        </span>
      ))}
    </span>
  )
}

interface LiveProps {
  readonly task: Task
  readonly segs: readonly Segment[]
  readonly focus: Focus | null
}

/** A block whose fill follows the clock while its focus session runs. */
function LiveBody({ task, segs, focus }: LiveProps) {
  const now = useNow(1000)
  const spent = spentMs(task, focus, now ?? 0) / 60_000
  return <BlockBody task={task} segs={segs} spentMinutes={spent} running={focus !== null} />
}

/** The body of a block, live when its focus session is on. */
export function TaskTiles({ task, segs, focus }: LiveProps) {
  if (focus !== null && focus.taskId === task.id) {
    return <LiveBody task={task} segs={segs} focus={focus} />
  }
  return (
    <BlockBody task={task} segs={segs} spentMinutes={task.focusedMs / 60_000} running={false} />
  )
}
