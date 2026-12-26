"use client"

import { useRef } from "react"

import {
  DragInstructions,
  LiveRegion,
  categoryLabel,
  formatDuration,
  minuteOfDay,
  timelineWindow,
  useNow,
  useScheduleDrag,
} from "../../../lib/tide"
import { Agenda } from "./agenda"
import { useEbb } from "./context"
import { Dial } from "./dial"
import styles from "./ebb.module.css"
import { minuteAtPoint, toneStyle } from "./geometry"
import { Shore } from "./shore"

/** Today: the shore of unscheduled tasks, the tide dial, and the day in order. */
export function TodayView() {
  const ui = useEbb()
  const now = useNow()
  const nowMinute = now === null ? null : minuteOfDay(now)
  const window = timelineWindow(nowMinute)
  const svgRef = useRef<SVGSVGElement | null>(null)

  const drag = useScheduleDrag({
    window,
    pointToMinute(x, y) {
      const svg = svgRef.current
      if (svg === null) return null
      return minuteAtPoint(svg.getBoundingClientRect(), x, y)
    },
    onDrop(task, start) {
      if (start !== null) ui.select(task.id)
    },
  })

  const ghost = drag.preview?.mode === "pointer" ? drag.preview : null

  return (
    <div className={styles.today}>
      <section className={styles.dialArea} aria-labelledby="ebb-dial-heading">
        <h2 id="ebb-dial-heading" className="sr-only">
          Day dial
        </h2>
        <Dial svgRef={svgRef} now={now} window={window} drag={drag} />
      </section>
      <Shore drag={drag} />
      <Agenda drag={drag} />
      {ghost !== null && (
        <div ref={drag.ghostRef} className={styles.ghost} aria-hidden="true">
          <div
            className={styles.ghostPebble}
            data-over={ghost.start !== null || ghost.overUnscheduled || undefined}
            style={toneStyle(ghost.task.category)}
          >
            <span className={styles.ghostTitle}>{ghost.task.title}</span>
            <span className={styles.ghostMeta}>
              {formatDuration(ghost.task.duration)} {categoryLabel(ghost.task.category)}
            </span>
          </div>
        </div>
      )}
      <DragInstructions id={drag.instructionsId} />
      <LiveRegion message={drag.announcement} />
    </div>
  )
}
