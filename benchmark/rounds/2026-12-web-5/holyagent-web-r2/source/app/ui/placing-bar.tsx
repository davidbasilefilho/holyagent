"use client"

import { IconArrowLeft, IconArrowRight, IconX } from "@tabler/icons-react"
import { type KeyboardEvent, useEffect, useRef } from "react"

import { span } from "../lib/format"
import type { Placement } from "../lib/placement"
import type { Planner } from "../lib/planner"

import styles from "./ui.module.css"

interface Props {
  readonly planner: Planner
  readonly placement: Placement
  readonly theme: string | undefined
}

const EARLIER = new Set(["ArrowUp", "ArrowLeft"])
const LATER = new Set(["ArrowDown", "ArrowRight"])

function Bar({ planner, placement, theme }: Props) {
  const confirm = useRef<HTMLButtonElement>(null)
  useEffect(() => confirm.current?.focus({ preventScroll: true }), [])
  const { target } = placement
  const task = planner.find(target?.id ?? null)
  if (task === undefined || target === null || target.start === null) return null

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") placement.cancel()
    else if (EARLIER.has(event.key)) placement.nudge(-1)
    else if (LATER.has(event.key)) placement.nudge(1)
    else return
    event.preventDefault()
  }

  return (
    <div
      className={`${theme} ${styles["placing"]}`}
      role="toolbar"
      tabIndex={-1}
      aria-label={`Place ${task.title}`}
      onKeyDown={onKeyDown}
    >
      <output className={styles["placingText"]}>
        <strong>{task.title}</strong>{" "}
        <span>
          {span(target.start, task.duration)}
          {target.blocked === undefined ? "" : `, taken by ${target.blocked.title}`}
        </span>
      </output>
      <div className={styles["placingButtons"]}>
        <button type="button" className={styles["quiet"]} onClick={() => placement.nudge(-1)}>
          <IconArrowLeft size={18} aria-hidden="true" /> Earlier
        </button>
        <button type="button" className={styles["quiet"]} onClick={() => placement.nudge(1)}>
          Later <IconArrowRight size={18} aria-hidden="true" />
        </button>
        <button
          ref={confirm}
          data-confirm=""
          type="button"
          className={styles["primary"]}
          aria-disabled={target.blocked !== undefined}
          onClick={placement.drop}
        >
          Place here
        </button>
        <button
          type="button"
          className={styles["iconButton"]}
          aria-label="Cancel placing"
          onClick={placement.cancel}
        >
          <IconX size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

/**
 * The way to place a task without dragging it: the arrow keys or the buttons move the preview on
 * the day, Enter puts it down and Escape gives up.
 */
export function PlacingBar(props: Props) {
  return props.placement.target?.via === "keys" ? <Bar {...props} /> : null
}
