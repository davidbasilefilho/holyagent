"use client"

import {
  IconArrowLeft,
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconRipple,
} from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useEffect, useId, useRef } from "react"

import {
  TAG_LABEL,
  type Task,
  type TideState,
  findTask,
  focusedMs,
  formatClock,
  formatTimer,
  minuteOfDay,
  remainingMs,
  sessionMs,
  useNow,
} from "../../../lib/tide"
import { nextTask, plainDuration } from "./shared"
import { Wave } from "./Wave"
import styles from "./focus.module.css"

const IDLE_LEVEL = 0.5

interface FocusViewProps {
  readonly state: TideState
  readonly originRef: RefObject<DOMRect | null>
  readonly onBack: () => void
  readonly onStart: (id: string, origin: Element | null) => void
  readonly onDone: (id: string) => void
  readonly controls: TimerControls
}

export interface TimerControls {
  readonly pause: () => void
  readonly resume: () => void
  readonly stop: () => void
}

/** The immersive focus view: the screen is water, and its surface sinks as the time left drains. */
export function FocusView({ state, originRef, onBack, onStart, onDone, controls }: FocusViewProps) {
  const now = useNow("second")
  const rootRef = useRef<HTMLElement>(null)
  const headingId = useId()
  const timer = state.timer
  const task = findTask(state, timer.taskId)
  const offer = task ? undefined : nextTask(state, now === null ? null : minuteOfDay(now))

  // The one orchestrated moment: the water grows out of the block it came from.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const origin = originRef.current
    originRef.current = null
    const reveal = root.querySelectorAll<HTMLElement>("[data-reveal]")
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" })
      return
    }
    const box = root.getBoundingClientRect()
    const radius = getComputedStyle(root).borderTopLeftRadius || "0px"
    const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max)
    const from =
      origin && origin.width > 0 && origin.height > 0
        ? `inset(${clamp(origin.top - box.top, box.height)}px ${clamp(box.right - origin.right, box.width)}px ${clamp(box.bottom - origin.bottom, box.height)}px ${clamp(origin.left - box.left, box.width)}px round 14px)`
        : `inset(100% 0px 0px 0px round ${radius})`
    root.animate([{ clipPath: from }, { clipPath: `inset(0px 0px 0px 0px round ${radius})` }], {
      duration: 480,
      easing: "cubic-bezier(0.32, 0.72, 0, 1)",
    })
    for (const element of reveal) {
      element.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 320,
        delay: 220,
        easing: "ease-out",
        fill: "backwards",
      })
    }
  }, [originRef])

  let level = IDLE_LEVEL
  let status: "running" | "paused" | "idle" = "idle"
  if (task) {
    const planned = task.duration * 60_000
    level = Math.min(1, Math.max(0, remainingMs(task, timer, now) / planned))
    status = timer.status === "paused" ? "paused" : "running"
  }

  const { pause, resume, stop } = controls

  return (
    <section
      ref={rootRef}
      className={styles.focus}
      data-status={status}
      style={{ "--level": level } as CSSProperties}
      aria-labelledby={headingId}
    >
      <div className={styles.air}>
        <FocusText task={task} state={state} now={now} headingId={headingId} tone="air" />
      </div>

      <div className={styles.level} aria-hidden>
        <Wave className={styles.waveBack} amplitude={6} depth={18} reverse paused={status === "paused"} />
        <div className={styles.body}>
          {/* The water drifts sideways under a wavy mask; its copy of the words drifts back, so they stay put. */}
          <div className={styles.drift}>
            <div className={styles.undrift}>
              <div className={styles.inner} inert>
                <FocusText task={task} state={state} now={now} tone="water" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className={styles.topBar}>
        <button type="button" className={styles.back} onClick={onBack}>
          <IconArrowLeft size={20} aria-hidden />
          Back to today
        </button>
        {task && now !== null ? (
          <p className={styles.session}>
            This session <span className={styles.sessionTime}>{formatTimer(sessionMs(timer, now))}</span>
          </p>
        ) : null}
      </div>

      <div className={styles.floor} data-reveal="">
        {task ? (
          <fieldset className={styles.controls}>
            <legend className={styles.visuallyHidden}>Focus timer</legend>
            {status === "paused" ? (
              <RoundButton label="Resume" primary onClick={resume} icon={<IconPlayerPlayFilled size={34} aria-hidden />} />
            ) : (
              <RoundButton label="Pause" primary onClick={pause} icon={<IconPlayerPauseFilled size={34} aria-hidden />} />
            )}
            <RoundButton label="Stop" onClick={stop} icon={<IconPlayerStopFilled size={24} aria-hidden />} />
            <RoundButton label="Done" onClick={() => onDone(task.id)} icon={<IconCheck size={26} stroke={2.5} aria-hidden />} />
          </fieldset>
        ) : offer ? (
          <div className={styles.offer}>
            <p className={styles.offerLabel}>Next up</p>
            <p className={styles.offerTitle}>{offer.title}</p>
            <p className={styles.offerMeta}>
              {offer.start === null
                ? `Unscheduled, ${plainDuration(offer.duration)}`
                : `${formatClock(offer.start)} to ${formatClock(offer.start + offer.duration)}, ${TAG_LABEL[offer.tag].toLowerCase()}`}
            </p>
            <button type="button" className={styles.startButton} onClick={() => onStart(offer.id, null)}>
              <IconPlayerPlayFilled size={20} aria-hidden />
              Start focus
            </button>
          </div>
        ) : (
          <div className={styles.offer}>
            <p className={styles.offerTitle}>Every task is done.</p>
            <p className={styles.offerMeta}>Add one from Today when something comes up.</p>
          </div>
        )}
      </div>
    </section>
  )
}

/** The words and the countdown, drawn twice: dark in the air above the surface and white in the water. */
function FocusText({
  task,
  state,
  now,
  tone,
  headingId,
}: {
  readonly task: Task | undefined
  readonly state: TideState
  readonly now: number | null
  readonly tone: "air" | "water"
  readonly headingId?: string
}) {
  const air = tone === "air"
  const Heading = air ? "h2" : "p"
  if (!task) {
    return (
      <div className={styles.text} data-tone={tone} data-reveal="">
        <p className={styles.kicker}>Focus</p>
        <Heading id={headingId} className={styles.idleTitle}>
          Nothing in focus
        </Heading>
        <p className={styles.sub}>Still water. Start a task and watch the level fall as the time runs down.</p>
      </div>
    )
  }
  const left = remainingMs(task, state.timer, now)
  const over = left < 0
  const focusedMin = Math.floor(focusedMs(task, state.timer, now) / 60_000)
  const paused = state.timer.status === "paused"
  return (
    <div className={styles.text} data-tone={tone} data-reveal="">
      <p className={styles.kicker}>
        <span className={styles.kindDot} data-kind={task.tag} aria-hidden />
        {TAG_LABEL[task.tag]}
      </p>
      <Heading id={headingId} className={styles.taskTitle}>
        {task.title}
      </Heading>
      <p className={styles.countdown} role={air ? "timer" : undefined} data-over={over ? "" : undefined}>
        <span className={styles.digits}>{formatTimer(left)}</span>
        <span className={styles.visuallyHidden}>{over ? " over plan" : " left"}</span>
      </p>
      <p className={styles.sub}>
        {over
          ? `${plainDuration(Math.floor(-left / 60_000))} over the ${plainDuration(task.duration)} you planned.`
          : `${focusedMin} of ${task.duration} minutes focused.`}
        {paused ? " Paused." : ""}
      </p>
    </div>
  )
}

function RoundButton({
  label,
  icon,
  onClick,
  primary = false,
}: {
  readonly label: string
  readonly icon: React.ReactNode
  readonly onClick: () => void
  readonly primary?: boolean
}) {
  return (
    <div className={styles.roundItem}>
      <button
        type="button"
        className={styles.round}
        data-primary={primary ? "" : undefined}
        onClick={onClick}
        aria-label={label}
      >
        {icon}
      </button>
      <span className={styles.roundLabel} aria-hidden>
        {label}
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------------------------------------
 * The compact focus card beside the timeline on wide screens
 * ---------------------------------------------------------------------------------------------- */

export function FocusCard({
  state,
  controls,
  timedTask,
  onOpen,
}: {
  readonly state: TideState
  readonly controls: TimerControls
  readonly timedTask: Task | undefined
  readonly onOpen: (id: string, origin: Element | null) => void
}) {
  const now = useNow("second")
  const glassRef = useRef<HTMLDivElement>(null)
  const headingId = useId()
  const timer = state.timer
  const offer = timedTask ? undefined : nextTask(state, now === null ? null : minuteOfDay(now))

  if (!timedTask) {
    return (
      <section className={styles.card} aria-labelledby={headingId}>
        <h2 id={headingId} className={styles.cardHeading}>
          Focus
        </h2>
        <div className={styles.cardIdle}>
          <p className={styles.cardText}>Nothing in focus.</p>
          {offer ? (
            <>
              <p className={styles.cardNext}>
                Next up: <strong>{offer.title}</strong>
                {offer.start === null ? "" : `, ${formatClock(offer.start)}`}
              </p>
              <button type="button" className={styles.cardStart} onClick={() => onOpen(offer.id, null)}>
                <IconPlayerPlayFilled size={18} aria-hidden />
                Start focus
              </button>
            </>
          ) : null}
        </div>
      </section>
    )
  }

  const left = remainingMs(timedTask, timer, now)
  const level = Math.min(1, Math.max(0, left / (timedTask.duration * 60_000)))
  const paused = timer.status === "paused"
  return (
    <section className={styles.card} aria-labelledby={headingId} data-status={timer.status}>
      <h2 id={headingId} className={styles.cardHeading}>
        In focus
      </h2>
      <div className={styles.cardBody}>
        <div
          ref={glassRef}
          className={styles.glass}
          data-water-origin={timedTask.id}
          style={{ "--level": level } as CSSProperties}
          aria-hidden
        >
          <div className={styles.glassWater}>
            <Wave className={styles.glassWave} amplitude={3} depth={3} paused={paused} />
          </div>
        </div>
        <div className={styles.cardInfo}>
          <p className={styles.cardTitle}>{timedTask.title}</p>
          <p className={styles.cardCountdown}>
            {formatTimer(left)}
            <span className={styles.cardLeft}>{left < 0 ? " over" : paused ? " left, paused" : " left"}</span>
          </p>
        </div>
      </div>
      <div className={styles.cardActions}>
        {paused ? (
          <button type="button" className={styles.cardRound} onClick={controls.resume} aria-label="Resume">
            <IconPlayerPlayFilled size={20} aria-hidden />
          </button>
        ) : (
          <button type="button" className={styles.cardRound} onClick={controls.pause} aria-label="Pause">
            <IconPlayerPauseFilled size={20} aria-hidden />
          </button>
        )}
        <button type="button" className={styles.cardRound} onClick={controls.stop} aria-label="Stop">
          <IconPlayerStopFilled size={18} aria-hidden />
        </button>
        <button
          type="button"
          className={styles.cardOpen}
          onClick={() => onOpen(timedTask.id, glassRef.current)}
        >
          <IconRipple size={18} aria-hidden />
          Open focus
        </button>
      </div>
    </section>
  )
}
