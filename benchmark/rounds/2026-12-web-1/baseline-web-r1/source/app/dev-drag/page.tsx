"use client"

import { useRef } from "react"

import {
  DragInstructions,
  LiveRegion,
  TideProvider,
  scheduledTasks,
  unscheduledTasks,
  useScheduleDrag,
  useTide,
  DEFAULT_WINDOW,
  formatClock,
} from "../../lib/tide"

function Inner() {
  const { state } = useTide()
  const track = useRef<HTMLDivElement>(null)
  const w = DEFAULT_WINDOW
  const drag = useScheduleDrag({
    window: w,
    pointToMinute(x, y) {
      const r = track.current?.getBoundingClientRect()
      if (!r || x < r.left || x > r.right || y < r.top || y > r.bottom) return null
      return w.start + ((y - r.top) / r.height) * (w.end - w.start)
    },
  })
  return (
    <div style={{ display: "flex", gap: 20 }}>
      <ul data-tide-dropzone="unscheduled" id="list" style={{ width: 200 }}>
        {unscheduledTasks(state.tasks).map((t) => (
          <li key={t.id}>
            <button type="button" {...drag.handleProps(t)} style={{ touchAction: "none" }}>
              {t.title}
            </button>
          </li>
        ))}
      </ul>
      <div ref={track} id="track" style={{ position: "relative", height: 900, width: 300, background: "#eee" }}>
        {scheduledTasks(state.tasks).map((t) => (
          <button
            type="button"
            key={t.id}
            {...drag.handleProps(t)}
            data-start={t.start}
            style={{ position: "absolute", top: ((t.start - w.start) / (w.end - w.start)) * 900, left: 0 }}
          >
            {t.title} {formatClock(t.start)}
          </button>
        ))}
        {drag.preview?.start != null && <div id="preview">{formatClock(drag.preview.start)}</div>}
      </div>
      {drag.preview?.mode === "pointer" && (
        <div ref={drag.ghostRef} id="ghost" style={{ position: "fixed", left: 0, top: 0, pointerEvents: "none" }}>
          {drag.preview.task.title}
        </div>
      )}
      <DragInstructions id={drag.instructionsId} />
      <LiveRegion message={drag.announcement} />
    </div>
  )
}

export default function Page() {
  return (
    <TideProvider>
      <Inner />
    </TideProvider>
  )
}
