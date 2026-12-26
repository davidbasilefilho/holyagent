"use client"

/**
 * The awaiting platform: services without a time yet, waiting at the side of the board. Drag one
 * onto the board by its handle, or pick it up with Enter and place it with the arrow keys.
 */

import { IconChevronDown } from "@tabler/icons-react"
import { use, useRef, useState, type ReactNode, type RefObject } from "react"

import type { Task } from "../../../lib/tide/data"
import { durationLong, numberWord } from "../../../lib/tide/format"
import styles from "./departures.module.css"
import { FlapText, StillContext } from "./Flap"
import { dur4, upper } from "./model"
import { RowMenu } from "./RowMenu"
import { useFlip } from "./useFlip"

interface PlatformProps {
  readonly ready: boolean
  readonly tasks: readonly Task[]
  readonly panelRef: RefObject<HTMLElement | null>
  readonly dropping: boolean
  readonly movingId: string | null
  readonly nextFree: (task: Task) => number | null
  readonly grip: (task: Task) => ReactNode
  readonly onEdit: (id: string) => void
}

export function Platform({
  ready,
  tasks,
  panelRef,
  dropping,
  movingId,
  nextFree,
  grip,
  onEdit,
}: PlatformProps) {
  const still = use(StillContext)
  const [open, setOpen] = useState(true)
  const flipRoot = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  useFlip(
    flipRoot,
    overlay,
    tasks.map((task) => `${task.id}:${task.title}:${task.duration}:${task.done}`).join(","),
    still,
  )

  return (
    <aside
      ref={panelRef}
      className={styles.platform}
      aria-labelledby="v2-platform-title"
      data-dropping={dropping ? "" : undefined}
      data-open={open ? "" : undefined}
    >
      <div className={styles.platformHead}>
        <h2 id="v2-platform-title" className={styles.platformTitle}>
          Awaiting platform
        </h2>
        <span className={styles.platformCount}>
          <FlapText
            text={ready ? String(tasks.length).padStart(2, "0") : "  "}
            cells={2}
            label={ready ? `${numberWord(tasks.length)} waiting` : null}
          />
        </span>
        <button
          type="button"
          className={styles.platformToggle}
          aria-expanded={open}
          aria-controls="v2-platform-list"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="sr-only">{open ? "Fold the platform" : "Open the platform"}</span>
          <IconChevronDown aria-hidden="true" size="1.1em" stroke={2.5} className={styles.chevron} />
        </button>
      </div>
      <div ref={flipRoot} className={styles.platformBody} id="v2-platform-list">
        <ul className={styles.platformList} aria-label="Services awaiting a time">
          {tasks.map((task, index) => (
            <li
              key={task.id}
              className={styles.waiting}
              data-flip={task.id}
              data-moving={task.id === movingId ? "" : undefined}
              data-done={task.done ? "" : undefined}
            >
              <span className={styles.cGrip}>{grip(task)}</span>
              <span className={styles.waitingName}>
                <FlapText
                  text={upper(task.title)}
                  delay={Math.min(index, 8) * 50}
                  step={10}
                  label={task.done ? `${task.title}, done` : task.title}
                />
              </span>
              <span className={styles.waitingDur}>
                <FlapText
                  text={dur4(task.duration)}
                  cells={4}
                  delay={Math.min(index, 8) * 50 + 60}
                  label={durationLong(task.duration)}
                />
              </span>
              <span className={styles.cMenu}>
                <RowMenu task={task} onEdit={onEdit} nextFree={nextFree(task)} />
              </span>
            </li>
          ))}
        </ul>
        {ready && tasks.length === 0 ? (
          <p className={styles.platformEmpty}>Every service has a time on the board.</p>
        ) : null}
        <div ref={overlay} className={styles.overlay} aria-hidden="true" />
      </div>
      <p className={styles.platformHint} id="v2-move-hint">
        Drag a service by its handle, or press Enter on the handle, then the arrow keys to choose a
        time (Shift for an hour, Home and End for the first and last free slot), Enter to drop and
        Escape to cancel.
      </p>
    </aside>
  )
}
