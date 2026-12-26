"use client"

import { IconPlayerPauseFilled, IconPlayerPlayFilled, IconPlayerStopFilled } from "@tabler/icons-react"

import {
  categoryLabel,
  formatDuration,
  formatSpan,
  sessionElapsedMs,
  taskProgress,
  taskRemainingMs,
  useNow,
  useTide,
} from "../../../lib/tide"
import base from "./console.module.css"
import s from "./transport.module.css"
import { CATEGORY_CODE, cx, hms, useConsoleUI, wallClock } from "./ui"

const SEGMENTS = 24

type Status = "rec" | "paused" | "armed" | "idle"

const STATUS_LABEL: Readonly<Record<Status, string>> = {
  rec: "Rec",
  paused: "Hold",
  armed: "Armed",
  idle: "Idle",
}

/** The focus timer as a DAW transport: docked at the top on wide screens, at the bottom on phones. */
export function Transport() {
  const { state } = useTide()
  const ui = useConsoleUI()
  const now = useNow()
  const focus = state.focus
  const focusTask = focus === null ? undefined : state.tasks.find((task) => task.id === focus.taskId)
  const armedTask =
    focus === null && ui.selectedId !== null ? state.tasks.find((task) => task.id === ui.selectedId) : undefined
  const task = focusTask ?? armedTask

  const status: Status = focus !== null ? (focus.status === "running" ? "rec" : "paused") : task ? "armed" : "idle"
  const elapsed = sessionElapsedMs(focus, now)
  const remaining = task === undefined ? null : taskRemainingMs(task, focus, now)
  const progress = task === undefined ? 0 : taskProgress(task, focus, now)
  const over = remaining !== null && remaining < 0
  const lit = over ? SEGMENTS : Math.floor(progress * SEGMENTS)

  let playLabel: string
  let onPlay: (() => void) | undefined
  if (focus !== null && focus.status === "running") {
    playLabel = "Pause focus"
    onPlay = ui.pauseFocus
  } else if (focus !== null) {
    playLabel = `Resume focus${focusTask ? ` on ${focusTask.title}` : ""}`
    onPlay = ui.resumeFocus
  } else if (armedTask !== undefined) {
    playLabel = `Start focus on ${armedTask.title}`
    onPlay = () => ui.startFocus(armedTask.id)
  } else {
    playLabel = "Start focus: select a clip first"
    onPlay = undefined
  }

  return (
    <section className={s.transport} data-status={status} aria-labelledby="transport-title">
      <h2 id="transport-title" className="sr-only">
        Focus transport
      </h2>

      <div className={s.controls}>
        <button
          type="button"
          className={s.play}
          onClick={onPlay}
          disabled={onPlay === undefined}
          aria-label={playLabel}
          title={playLabel}
        >
          {status === "rec" ? (
            <IconPlayerPauseFilled size={18} aria-hidden />
          ) : (
            <IconPlayerPlayFilled size={18} aria-hidden />
          )}
        </button>
        <button
          type="button"
          className={s.stop}
          onClick={ui.stopFocus}
          disabled={focus === null}
          aria-label="Stop focus"
          title="Stop focus"
        >
          <IconPlayerStopFilled size={14} aria-hidden />
        </button>
      </div>

      <div className={s.readoutBlock}>
        <span className={s.status}>
          <span className={s.led} aria-hidden />
          {STATUS_LABEL[status]}
        </span>
        <p className={s.readout}>
          <span className="sr-only">Session time </span>
          {hms(elapsed)}
        </p>
      </div>

      <div className={s.track}>
        {task === undefined ? (
          <>
            <p className={s.trackTitle} data-empty="">
              No clip armed
            </p>
            <p className={s.trackMeta}>Select a clip, then press play</p>
          </>
        ) : (
          <>
            <p className={s.trackTitle} data-cat={task.category}>
              <span className={s.trackCode} aria-hidden>
                {CATEGORY_CODE[task.category]}
              </span>
              <span className={s.trackName}>{task.title}</span>
            </p>
            <p className={s.trackMeta}>
              <span className="sr-only">{categoryLabel(task.category)}, </span>
              {task.start === null ? "Clip bin" : formatSpan(task.start, task.duration)} · plan{" "}
              {formatDuration(task.duration)}
            </p>
          </>
        )}
      </div>

      <div className={s.remain} data-over={over ? "" : undefined}>
        <span className={s.remainLabel}>{over ? "Over" : "Remain"}</span>
        <span className={s.remainValue}>
          {remaining === null ? "--:--:--" : `${over ? "+" : ""}${hms(remaining)}`}
        </span>
      </div>

      <div className={s.meterBlock}>
        <meter className="sr-only" min={0} max={1} value={progress} aria-label="Share of the plan focused">
          {Math.round(progress * 100)}%
        </meter>
        <div className={s.meter} data-over={over ? "" : undefined} aria-hidden>
          {Array.from({ length: SEGMENTS }, (_, index) => (
            <span key={index} className={s.segment} data-lit={index < lit ? "" : undefined} />
          ))}
        </div>
        <span className={s.meterValue} aria-hidden>
          {Math.round(progress * 100)
            .toString()
            .padStart(3, " ")}
          %
        </span>
      </div>

      <p className={cx(s.clock)}>
        <span className={base.micro}>Now</span>
        <time className={s.clockValue}>{now === null ? "--:--:--" : wallClock(now)}</time>
      </p>
    </section>
  )
}
