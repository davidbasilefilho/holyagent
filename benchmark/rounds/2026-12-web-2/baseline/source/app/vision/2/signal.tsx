"use client"

import { IconArrowLeft } from "@tabler/icons-react"
import { GeistPixelSquare } from "geist/font/pixel"
import Link from "next/link"
import { useCallback, useRef, useState } from "react"

import {
  DAY_START,
  type DropTarget,
  formatClock,
  formatDurationShort,
  formatTimer,
  sessionElapsedMs,
  TideProvider,
  useNow,
  useScheduleDrag,
  useTide,
} from "../../../lib/tide"
import { Editor, type EditorTarget, PurgeDialog } from "./editor"
import { FocusPanel } from "./focus-panel"
import { Queue } from "./queue"
import styles from "./signal.module.css"
import { PX, TAG_CODE, tagVar } from "./signal-lib"
import { Telemetry } from "./telemetry"
import { Track } from "./track"

/** Vision 2: Tide as a flight recorder. */
export function Signal() {
  return (
    <TideProvider>
      <Console />
    </TideProvider>
  )
}

function Console() {
  const tide = useTide()
  const now = useNow(1000)
  const [selectedId, setSelectedId] = useState<string | null>("t-plan")
  const [editor, setEditorTarget] = useState<EditorTarget | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorSession, setEditorSession] = useState(0)
  const setEditor = (target: EditorTarget) => {
    setEditorTarget(target)
    setEditorSession((n) => n + 1)
    setEditorOpen(true)
  }
  const [purgeId, setPurgeId] = useState<string | null>(null)

  const scrollerRef = useRef<HTMLDivElement>(null)
  const tapeRef = useRef<HTMLDivElement>(null)
  const queueRef = useRef<HTMLElement>(null)

  const resolveTarget = useCallback((x: number, y: number): DropTarget => {
    const scroller = scrollerRef.current
    const tape = tapeRef.current
    if (scroller && tape) {
      const r = scroller.getBoundingClientRect()
      if (x >= r.left && x <= r.right && y >= r.top - 12 && y <= r.bottom + 12) {
        const t = tape.getBoundingClientRect()
        return { kind: "timeline", minute: DAY_START + (x - t.left) / PX }
      }
    }
    const queue = queueRef.current
    if (queue) {
      const q = queue.getBoundingClientRect()
      if (x >= q.left && x <= q.right && y >= q.top && y <= q.bottom) return { kind: "tray" }
    }
    return null
  }, [])

  const dragApi = useScheduleDrag({
    resolveTarget,
    getScrollContainer: () => scrollerRef.current,
  })
  const { drag, ghostRef } = dragApi
  const dragTask = drag ? tide.getTask(drag.taskId) : undefined

  const selected = selectedId ? tide.getTask(selectedId) : undefined

  const plannedToday = tide.scheduled.reduce((sum, task) => sum + task.durationMin, 0)
  const focusedTodayMs =
    tide.segments.reduce((sum, s) => sum + (s.endMin - s.startMin) * 60_000, 0) +
    (tide.focus?.status === "running" && now !== null && tide.focus.segmentStartedAt !== null
      ? Math.max(0, now - tide.focus.segmentStartedAt)
      : 0)
  const doneCount = tide.tasks.filter((t) => t.done).length
  const focusTask = tide.focus ? tide.getTask(tide.focus.taskId) : undefined

  const openEdit = (id: string) => setEditor({ mode: "edit", id })
  const requestPurge = (id: string) => setPurgeId(id)

  const purgeTask = purgeId ? tide.getTask(purgeId) : undefined

  return (
    <div className={`${styles.root} ${GeistPixelSquare.variable}`}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <Link href="/" prefetch={false} className={styles.back} aria-label="Back to all visions">
            <IconArrowLeft size={14} aria-hidden="true" />
          </Link>
          <div>
            <p className={styles.brandName}>
              TIDE<span aria-hidden="true">▸</span>SIGNAL
            </p>
            <p className={styles.brandSub}>Day recorder · unit 02</p>
          </div>
        </div>
        <h1 className={styles.srOnly}>Tide Signal: today&apos;s track, focus and weekly telemetry</h1>
        <dl className={styles.headStats}>
          <div>
            <dt>Planned</dt>
            <dd>{formatDurationShort(plannedToday)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{formatDurationShort(focusedTodayMs / 60_000)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {doneCount}/{tide.tasks.length}
            </dd>
          </div>
          <div className={styles.recStat} data-on={tide.focus ? tide.focus.status : "off"}>
            <dt>Rec</dt>
            <dd>
              <span className={styles.recLed} aria-hidden="true" />
              {tide.focus && focusTask
                ? `${tide.focus.status === "running" ? "REC" : "HOLD"} ${formatTimer(sessionElapsedMs(tide.focus, now))}`
                : "IDLE"}
            </dd>
          </div>
        </dl>
        <div className={styles.clock} aria-hidden="true">
          {now === null ? "--:--:--" : <Clock now={now} />}
        </div>
      </header>

      <main className={styles.grid}>
        <Track
          className={styles.areaTrack}
          scrollerRef={scrollerRef}
          tapeRef={tapeRef}
          drag={dragApi}
          now={now}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
        <Queue
          className={styles.areaQueue}
          ref={queueRef}
          drag={dragApi}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onEdit={openEdit}
          onPurge={requestPurge}
          onDetailedAdd={() => setEditor({ mode: "add" })}
        />
        <FocusPanel
          className={styles.areaFocus}
          task={selected}
          now={now}
          onSelect={setSelectedId}
          onEdit={openEdit}
          onPurge={requestPurge}
        />
        <Telemetry className={styles.areaTelemetry} />
      </main>

      <footer className={styles.footer}>
        <span>TIDE/SIGNAL FW 2.0</span>
        <span>Drag a task by its grip, or focus the grip and press Space, then the arrow keys.</span>
      </footer>

      {drag?.mode === "pointer" && dragTask ? (
        <div ref={ghostRef} className={styles.ghost} aria-hidden="true">
          <div
            className={styles.ghostInner}
            style={tagVar(dragTask.tag)}
            data-target={drag.target?.kind ?? "none"}
          >
            <span className={styles.ghostCode}>{TAG_CODE[dragTask.tag]}</span>
            <span className={styles.ghostTitle}>{dragTask.title}</span>
            <span className={styles.ghostTime}>
              {drag.target?.kind === "timeline"
                ? formatClock(drag.target.minute, "24h")
                : drag.target?.kind === "tray"
                  ? "UNTRACK"
                  : formatDurationShort(dragTask.durationMin)}
            </span>
          </div>
        </div>
      ) : null}

      <Editor
        target={editor}
        open={editorOpen}
        session={editorSession}
        onOpenChange={setEditorOpen}
        onPurge={requestPurge}
        onCreated={(id) => setSelectedId(id)}
      />
      <PurgeDialog
        task={purgeTask}
        onClose={() => setPurgeId(null)}
        onConfirm={() => {
          if (!purgeTask) return
          tide.removeTask(purgeTask.id)
          tide.announce(`${purgeTask.title} deleted.`)
          if (selectedId === purgeTask.id) setSelectedId(null)
          setEditorOpen(false)
          setPurgeId(null)
        }}
      />
    </div>
  )
}

function Clock({ now }: { readonly now: number }) {
  const d = new Date(now)
  const pad = (n: number) => String(n).padStart(2, "0")
  return (
    <>
      {pad(d.getHours())}
      <span className={styles.colon}>:</span>
      {pad(d.getMinutes())}
      <span className={styles.colon}>:</span>
      <span className={styles.clockSec}>{pad(d.getSeconds())}</span>
    </>
  )
}
