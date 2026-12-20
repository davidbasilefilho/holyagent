"use client"

/**
 * The board itself: one dense row per service still to leave, in time order, under the boarding
 * band. Departed services roll off the top into a folded list that can be opened to edit or
 * reopen them.
 */

import { IconChevronDown } from "@tabler/icons-react"
import { use, useRef, useState, type ReactNode, type RefObject } from "react"

import type { Task } from "../../../lib/tide/data"
import { clock24, durationLong, numberWord } from "../../../lib/tide/format"
import styles from "./departures.module.css"
import { FlapText, StillContext } from "./Flap"
import { dur4, STATUS_WORD, upper, type Scheduled, type Status } from "./model"
import { RowMenu } from "./RowMenu"
import { useFlip } from "./useFlip"

export interface BoardLine {
  readonly task: Scheduled
  readonly status: Status
}

interface BoardProps {
  readonly sectionRef: RefObject<HTMLElement | null>
  readonly ready: boolean
  readonly due: readonly BoardLine[]
  readonly departed: readonly BoardLine[]
  /** The keyboard move preview, placed among the rows by its time. */
  readonly preview: Scheduled | null
  /** The service being moved (by keys or pointer), shown held in place. */
  readonly movingId: string | null
  /** Where a pointer drop would land, in pixels from the top of the list. */
  readonly dropLine: { y: number; start: number } | null
  readonly listRef: RefObject<HTMLOListElement | null>
  readonly grip: (task: Task) => ReactNode
  readonly onEdit: (id: string) => void
}

export function Board({
  sectionRef,
  ready,
  due,
  departed,
  preview,
  movingId,
  dropLine,
  listRef,
  grip,
  onEdit,
}: BoardProps) {
  const still = use(StillContext)
  const [showDeparted, setShowDeparted] = useState(false)
  const flipRoot = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)

  const lines: (BoardLine | { preview: Scheduled })[] = [...due]
  if (preview) {
    const at = lines.findIndex((line) => "task" in line && line.task.start > preview.start)
    lines.splice(at === -1 ? lines.length : at, 0, { preview })
  }

  const signature = [
    showDeparted ? departed.map((line) => key(line.task, line.status)).join(",") : `-${departed.length}`,
    lines.map((line) => ("preview" in line ? `p${line.preview.start}` : key(line.task, line.status))).join(","),
  ].join("|")
  useFlip(flipRoot, overlay, signature, still)

  const count = departed.length

  return (
    <section ref={sectionRef} className={styles.board} aria-labelledby="v2-board-title">
      <h2 id="v2-board-title" className="sr-only">
        Departures
      </h2>
      <div className={styles.columns} aria-hidden="true">
        <span />
        <span>Time</span>
        <span>Service</span>
        <span className={styles.colDur}>Dur</span>
        <span className={styles.colStatus}>Status</span>
        <span />
      </div>

      <div className={styles.departedBar}>
        <button
          type="button"
          className={styles.departedToggle}
          aria-expanded={showDeparted}
          aria-controls="v2-departed"
          disabled={!ready || count === 0}
          onClick={() => setShowDeparted((open) => !open)}
        >
          <IconChevronDown aria-hidden="true" size="1em" stroke={2.5} className={styles.chevron} />
          <FlapText text={String(count).padStart(2, "0")} cells={2} label={null} />
          <span>Departed</span>
          <span className="sr-only">
            {`, ${numberWord(count)} ${count === 1 ? "service" : "services"}`}
          </span>
          <span className={styles.departedHint}>{showDeparted ? "Hide" : "Show"}</span>
        </button>
      </div>

      <div ref={flipRoot} className={styles.flipRoot}>
        <ol
          id="v2-departed"
          className={styles.rows}
          aria-label="Departed services"
          hidden={!showDeparted || count === 0}
        >
          {showDeparted
            ? departed.map((line, index) => (
                <Row
                  key={line.task.id}
                  line={line}
                  index={index}
                  variant="departed"
                  grip={grip(line.task)}
                  onEdit={onEdit}
                />
              ))
            : null}
        </ol>

        <ol ref={listRef} className={styles.rows} aria-label="Services still to leave">
          {lines.map((line, index) =>
            "preview" in line ? (
              <PreviewRow key="preview" task={line.preview} />
            ) : (
              <Row
                key={line.task.id}
                line={line}
                index={index}
                variant="due"
                moving={line.task.id === movingId}
                grip={grip(line.task)}
                onEdit={onEdit}
              />
            ),
          )}
        </ol>

        {ready && lines.length === 0 ? (
          <p className={styles.boardEmpty}>No further services on the board.</p>
        ) : null}

        {dropLine ? (
          <div
            className={styles.dropLine}
            style={{ transform: `translateY(${dropLine.y}px)` }}
            aria-hidden="true"
          >
            <span className={styles.dropLabel}>
              <FlapText text={clock24(dropLine.start)} cells={5} enter={false} label={null} />
            </span>
          </div>
        ) : null}
        <div ref={overlay} className={styles.overlay} aria-hidden="true" />
      </div>

      <p className={styles.boardEnd}>
        <span aria-hidden="true">End of today’s departures</span>
      </p>
    </section>
  )
}

function key(task: Scheduled, status: Status): string {
  return `${task.id}:${task.start}:${task.duration}:${status}:${task.title}`
}

function Row({
  line,
  index,
  variant,
  moving = false,
  grip,
  onEdit,
}: {
  readonly line: BoardLine
  readonly index: number
  readonly variant: "due" | "departed"
  readonly moving?: boolean
  readonly grip: ReactNode
  readonly onEdit: (id: string) => void
}) {
  const { task, status } = line
  const delay = Math.min(index, 10) * 55
  return (
    <li
      className={styles.row}
      data-flip={task.id}
      data-variant={variant}
      data-moving={moving ? "" : undefined}
      data-id={variant === "due" ? task.id : undefined}
      data-start={variant === "due" ? task.start : undefined}
      data-end={variant === "due" ? task.start + task.duration : undefined}
    >
      <span className={styles.cGrip}>{grip}</span>
      <span className={styles.cTime}>
        <FlapText text={clock24(task.start)} cells={5} delay={delay} label={clock24(task.start)} />
      </span>
      <span className={styles.cName}>
        <FlapText text={upper(task.title)} delay={delay + 40} step={10} label={task.title} />
      </span>
      <span className={styles.cDur}>
        <FlapText
          text={dur4(task.duration)}
          cells={4}
          delay={delay + 80}
          label={durationLong(task.duration)}
        />
      </span>
      <span className={styles.cStatus} data-status={status}>
        <FlapText
          text={STATUS_WORD[status]}
          delay={delay + 120}
          label={STATUS_WORD[status].toLowerCase()}
        />
      </span>
      <span className={styles.cMenu}>
        <RowMenu task={task} onEdit={onEdit} />
      </span>
    </li>
  )
}

function PreviewRow({ task }: { readonly task: Scheduled }) {
  return (
    <li className={styles.row} data-flip="preview" data-variant="preview" aria-hidden="true">
      <span className={styles.cGrip} />
      <span className={styles.cTime}>
        <FlapText text={clock24(task.start)} cells={5} enter={false} label={null} />
      </span>
      <span className={styles.cName}>
        <FlapText text={upper(task.title)} enter={false} label={null} />
      </span>
      <span className={styles.cDur}>
        <FlapText text={dur4(task.duration)} cells={4} enter={false} label={null} />
      </span>
      <span className={styles.cStatus} data-status="moving">
        <FlapText text="MOVING" enter={false} label={null} />
      </span>
      <span className={styles.cMenu} />
    </li>
  )
}
