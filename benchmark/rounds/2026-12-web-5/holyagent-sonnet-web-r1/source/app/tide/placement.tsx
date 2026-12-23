"use client"

import { IconMinus, IconPlus } from "@tabler/icons-react"
import { type KeyboardEvent, useEffect, useRef } from "react"

import { clockText, conflictAt, DAY_END, DAY_START, SLOT, spanText } from "./model"
import { focusTask, prefersReducedMotion } from "./use-task-drag"
import type { Tide } from "./use-tide"

const STEPS: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowUp: -1,
  ArrowRight: 1,
  ArrowDown: 1,
  PageUp: -4,
  PageDown: 4,
}

interface PlacementProps {
  readonly tide: Tide
  readonly styles: Readonly<Record<string, string>>
}

const PlacementControls = ({ tide, styles }: PlacementProps) => {
  const { placing, placingTask: task } = tide
  const dial = useRef<HTMLInputElement>(null)
  const start = placing?.start

  useEffect(() => dial.current?.focus({ preventScroll: true }), [])

  useEffect(() => {
    if (start === undefined) return
    document.querySelector("[data-slot-preview]")?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: prefersReducedMotion() ? "instant" : "smooth",
    })
  }, [start])

  if (placing === null || task === undefined) return null
  const blocker = conflictAt(tide.tasks, task.id, placing.start, task.minutes)
  const span = spanText(placing.start, task.minutes)

  const confirm = () => {
    tide.placeConfirm()
    if (blocker === undefined) focusTask(task.id)
  }
  const cancel = () => {
    tide.placeCancel()
    focusTask(task.id)
  }
  const press = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault()
      cancel()
      return
    }
    if (event.target !== dial.current) return
    const steps = STEPS[event.key]
    if (steps !== undefined) {
      event.preventDefault()
      tide.placeNudge(steps)
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      confirm()
    }
  }

  return (
    // The keys are the slider's own; the group only adds Escape for the buttons beside it.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <fieldset aria-label={`Place ${task.title}`} className={styles["plcBar"]} onKeyDown={press}>
      <button
        type="button"
        className={styles["plcStep"]}
        aria-label="15 minutes earlier"
        onClick={() => tide.placeNudge(-1)}
      >
        <IconMinus size={18} aria-hidden="true" />
      </button>
      <div className={styles["plcDial"]}>
        <input
          ref={dial}
          type="range"
          className="cover"
          min={DAY_START}
          max={DAY_END - task.minutes}
          step={SLOT}
          value={placing.start}
          aria-label={`Start of ${task.title}`}
          aria-valuetext={blocker === undefined ? span : `${span}, taken by ${blocker.title}`}
          aria-describedby="placement-keys"
          onChange={(event) => tide.placeNudge((Number(event.target.value) - placing.start) / SLOT)}
        />
        <strong className={styles["plcTime"]}>{clockText(placing.start)}</strong>
        <span className={styles["plcTitle"]}>
          {blocker === undefined ? task.title : `Taken by ${blocker.title}`}
        </span>
      </div>
      <button
        type="button"
        className={styles["plcStep"]}
        aria-label="15 minutes later"
        onClick={() => tide.placeNudge(1)}
      >
        <IconPlus size={18} aria-hidden="true" />
      </button>
      <button type="button" className={styles["plcConfirm"]} onClick={confirm}>
        Place here
      </button>
      <button type="button" className={styles["plcCancel"]} onClick={cancel}>
        Cancel
      </button>
      <span id="placement-keys" hidden>
        Arrow keys move it by 15 minutes, Page Up and Page Down by an hour. Enter places it, Escape
        cancels.
      </span>
    </fieldset>
  )
}

/**
 * Placing a task without dragging it: a slider over the start times with buttons beside it, for the
 * keyboard, a screen reader and a finger. The vision draws the slot it would take and marks it with
 * `data-slot-preview`, which is kept in view.
 */
export const Placement = (props: PlacementProps) =>
  props.tide.placing === null ? null : <PlacementControls {...props} />
