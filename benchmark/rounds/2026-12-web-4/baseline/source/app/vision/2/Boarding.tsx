"use client"

/**
 * The boarding band: the one service held at the top of the board, at the larger size. It shows
 * the service in focus with its minutes left, or the next service due with a Board action. The
 * countdown turns once a minute.
 */

import { Button } from "@base-ui/react/button"
import {
  IconCheck,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
} from "@tabler/icons-react"
import { useRef, type ReactNode, type RefObject } from "react"

import { clock24, durationLong } from "../../../lib/tide/format"
import { focusedMs, remainingMs, useNow, type TideState } from "../../../lib/tide/store"
import { arrive, boardNow, holdFocus, resumeFocus, stopFocus } from "./actions"
import styles from "./departures.module.css"
import { FlapText } from "./Flap"
import { dur4, num, STATUS_WORD, upper, type Scheduled, type Status } from "./model"

interface BoardingProps {
  readonly sectionRef: RefObject<HTMLElement | null>
  readonly state: TideState | null
  readonly task: Scheduled | null
  readonly status: Status | null
  readonly grip: ReactNode
  readonly onEdit: (id: string) => void
  readonly onAdd: () => void
}

type Mode = "idle" | "empty" | "boarding" | "hold" | "next"

const HEADING: Record<Mode, string> = {
  idle: "Opening the board",
  empty: "No further services",
  boarding: "Now boarding",
  hold: "On hold",
  next: "Next service",
}

export function Boarding({ sectionRef, state, task, status, grip, onEdit, onAdd }: BoardingProps) {
  const now = useNow(1000)
  const primary = useRef<HTMLButtonElement>(null)
  const mode: Mode =
    !state || now === null
      ? "idle"
      : !task
        ? "empty"
        : status === "boarding"
          ? "boarding"
          : status === "hold"
            ? "hold"
            : "next"

  // Minutes shown in the countdown: the time left in focus, or the minutes until departure.
  let count = "   "
  let countLabel = "Min left"
  let spoken = ""
  let segments = 0
  let lit = 0
  if (state && task && now !== null) {
    const total = task.duration
    segments = Math.max(1, Math.round(total / 5))
    lit = Math.floor(focusedMs(task, state.timer, now) / 60_000 / 5)
    if (mode === "boarding" || mode === "hold") {
      const left = Math.ceil(remainingMs(task, state.timer, now) / 60_000)
      count = num(left, 3)
      countLabel = "Min left"
      spoken = `${durationLong(left)} left`
    } else {
      const until = Math.ceil((state.dayStart + task.start * 60_000 - now) / 60_000)
      if (until > 0) {
        count = num(until, 3)
        countLabel = "Min to go"
        spoken = `departs in ${durationLong(until)}`
      } else {
        count = "NOW"
        countLabel = "Due"
        spoken = "due now"
      }
    }
  }

  const refocus = () => requestAnimationFrame(() => primary.current?.focus())

  return (
    <section ref={sectionRef} className={styles.band} data-mode={mode} aria-labelledby="v2-band-title">
      <div className={styles.bandHead}>
        <h2 id="v2-band-title" className={styles.bandTitle}>
          <FlapText text={upper(HEADING[mode])} label={HEADING[mode]} step={12} />
        </h2>
        <span className={styles.bandMeta}>
          {task ? (
            <FlapText
              text={`${clock24(task.start)}–${clock24(task.start + task.duration)}`}
              label={`Scheduled ${clock24(task.start)} to ${clock24(task.start + task.duration)}`}
            />
          ) : null}
        </span>
      </div>

      <div className={styles.bandGrid}>
        <span className={styles.bandGrip}>{grip}</span>
        <span className={styles.bandTime}>
          <FlapText
            text={task ? clock24(task.start) : ""}
            cells={5}
            label={task ? clock24(task.start) : null}
          />
        </span>
        <span className={styles.bandName}>
          <FlapText text={task ? upper(task.title) : ""} label={task?.title ?? null} delay={60} />
        </span>
        <span className={styles.bandCount} data-mode={mode}>
          <FlapText text={count} cells={3} align="right" label={spoken || null} />
        </span>
        <div className={styles.bandFoot}>
        <span className={styles.bandCountLabel} aria-hidden="true">
          {countLabel}
        </span>
        <span className={styles.bandDur}>
          <FlapText
            text={task ? dur4(task.duration) : "    "}
            cells={4}
            label={task ? `${durationLong(task.duration)} planned` : null}
          />
        </span>
        <span className={styles.segments} aria-hidden="true">
          {Array.from({ length: segments }, (_, index) => (
            // oxlint-disable-next-line react/no-array-index-key
            <span key={index} className={styles.segment} data-lit={index < lit ? "" : undefined} />
          ))}
        </span>
        <span className={styles.bandStatus} data-status={status ?? undefined}>
          {status ? <FlapText text={STATUS_WORD[status]} label={STATUS_WORD[status].toLowerCase()} /> : null}
        </span>
        <span className={styles.bandActions}>
          {state && mode === "empty" ? (
            <Button ref={primary} className={styles.primary} onClick={onAdd}>
              <IconPlus aria-hidden="true" size="1em" stroke={2.5} />
              Add service
            </Button>
          ) : null}
          {state && task && mode !== "idle" && mode !== "empty" ? (
            <>
              <Button
                ref={primary}
                className={styles.primary}
                onClick={() => {
                  if (mode === "boarding") holdFocus(state, task)
                  else if (mode === "hold") resumeFocus(state, task)
                  else boardNow(task)
                }}
              >
                {mode === "boarding" ? (
                  <IconPlayerPause aria-hidden="true" size="1em" stroke={2.5} />
                ) : (
                  <IconPlayerPlay aria-hidden="true" size="1em" stroke={2.5} />
                )}
                {mode === "boarding" ? "Hold" : mode === "hold" ? "Resume" : "Board"}
              </Button>
              {mode === "boarding" || mode === "hold" ? (
                <Button
                  className={styles.secondary}
                  onClick={() => {
                    stopFocus(task)
                    refocus()
                  }}
                >
                  <IconPlayerStop aria-hidden="true" size="1em" stroke={2.5} />
                  Stop
                </Button>
              ) : null}
              <Button
                className={styles.secondary}
                onClick={() => {
                  arrive(task)
                  refocus()
                }}
              >
                <IconCheck aria-hidden="true" size="1em" stroke={2.5} />
                Arrived
              </Button>
              <Button className={styles.secondary} onClick={() => onEdit(task.id)}>
                <IconPencil aria-hidden="true" size="1em" stroke={2.5} />
                Edit
              </Button>
            </>
          ) : null}
        </span>
        </div>
      </div>
    </section>
  )
}
