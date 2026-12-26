"use client"

import { Button } from "@base-ui/react/button"
import { IconPlayerPause, IconPlayerPlay, IconPlayerStop, IconWaveSine } from "@tabler/icons-react"

import type { Task } from "../../../lib/tide/data"
import { clock24 } from "../../../lib/tide/format"
import { remainingMs, type Timer } from "../../../lib/tide/store"
import { hm, remainingParts, remainingWords } from "./util"

import s from "./shoreline.module.css"

interface TidePanelProps {
  readonly ready: boolean
  readonly task: Task | null
  readonly timer: Timer | null
  readonly now: number
  readonly nowMinute: number | null
  /** The task the tide could rise on next, when it is out. */
  readonly suggestion: Task | null
  readonly onStart: (task: Task) => void
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
}

/** The tide: the running focus session, with its remaining time as the one large figure. */
export function TidePanel(props: TidePanelProps) {
  const { task, timer, now, nowMinute, suggestion } = props

  if (!task || !timer) {
    return (
      <section className={s.tide} aria-labelledby="shore-tide-lead">
        <p id="shore-tide-lead" className={s.tideLead}>
          The tide is out.
        </p>
        <p className={s.tideIdle}>
          Choose a stone and let the water rise over it while you work on it.
        </p>
        {suggestion ? (
          <Button className={s.primary} onClick={() => props.onStart(suggestion)}>
            <IconWaveSine aria-hidden size={20} stroke={1.6} />
            <span>
              Let the tide rise on <span className={s.primaryTitle}>{suggestion.title}</span>
            </span>
          </Button>
        ) : props.ready ? (
          <p className={s.tideIdle}>Every stone ahead is done. A quiet shore.</p>
        ) : null}
      </section>
    )
  }

  const running = timer.startedAt !== null
  const left = remainingMs(task, timer, now)
  const parts = remainingParts(left)
  const ends = nowMinute === null ? null : clock24(nowMinute + left / 60_000)

  return (
    <section className={s.tide} aria-labelledby="shore-tide-lead">
      <p id="shore-tide-lead" className={s.tideLead}>
        {running ? "The tide is rising on " : "The tide is resting on "}
        <span className={s.tideTask}>{task.title}</span>
      </p>
      <p className={s.figure} data-paused={running ? undefined : ""}>
        <span className="sr-only">{remainingWords(left)} left</span>
        <span aria-hidden className={s.figureParts}>
          {parts.map((part) => (
            <span key={part.unit} className={s.figurePart}>
              <span className={s.figureValue}>{part.value}</span>
              <span className={s.figureUnit}>{part.unit}</span>
            </span>
          ))}
        </span>
      </p>
      <p className={s.tideMeta}>
        {running
          ? `left of ${hm(task.duration)}${ends ? `, covered by about ${ends}` : ""}`
          : `left of ${hm(task.duration)}, paused`}
      </p>
      <div className={s.tideControls}>
        {running ? (
          <Button className={s.quiet} onClick={props.onPause}>
            <IconPlayerPause aria-hidden size={18} stroke={1.6} />
            Pause
          </Button>
        ) : (
          <Button className={s.primarySmall} onClick={props.onResume}>
            <IconPlayerPlay aria-hidden size={18} stroke={1.6} />
            Resume
          </Button>
        )}
        <Button className={s.quiet} onClick={props.onStop}>
          <IconPlayerStop aria-hidden size={18} stroke={1.6} />
          Stop
        </Button>
      </div>
    </section>
  )
}
