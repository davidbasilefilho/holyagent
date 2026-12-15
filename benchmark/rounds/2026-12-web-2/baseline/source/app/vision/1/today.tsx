"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import {
  IconCheck,
  IconGripVertical,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react"
import { type RefObject, useEffect, useRef } from "react"

import {
  type CardPointerProps,
  type HandleProps,
  DAY_END,
  DAY_START,
  TAG_LABEL,
  type Task,
  type TideApi,
  formatClock,
  formatDuration,
  formatHour,
  formatSpan,
  formatTimer,
  layoutLanes,
  minuteOfDay,
  sessionElapsedMs,
  speakTimer,
  taskFocusedMs,
  taskProgress,
  taskRemainingMs,
  useNow,
  useScheduleDrag,
  useTide,
} from "../../../lib/tide"
import { AddStory } from "./add-story"
import styles from "./broadsheet.module.css"

/** Pixels per minute on the ledger: an hour is 96 px. */
const PX = 1.6
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 }, (_, i) => DAY_START / 60 + i)

type HandlePropsFn = (task: Task) => HandleProps
type CardPropsFn = (task: Task) => CardPointerProps

function inside(rect: DOMRect | undefined, x: number, y: number): boolean {
  return !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
}

function startFocus(tide: TideApi, task: Task) {
  tide.startFocus(task.id)
  const left = taskRemainingMs(task, null, null)
  tide.announce(
    `Focus started on ${task.title}. ${left > 0 ? `${speakTimer(left)} left.` : "Already over its planned time."}`,
  )
}

export function Today({ onEdit }: { readonly onEdit: (id: string) => void }) {
  const tide = useTide()
  const scrollRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLOListElement>(null)
  const indexRef = useRef<HTMLElement>(null)

  const dnd = useScheduleDrag({
    resolveTarget(x, y) {
      if (inside(indexRef.current?.getBoundingClientRect(), x, y)) return { kind: "tray" }
      const canvas = canvasRef.current?.getBoundingClientRect()
      if (canvas && inside(scrollRef.current?.getBoundingClientRect(), x, y)) {
        return { kind: "timeline", minute: DAY_START + (y - canvas.top) / PX }
      }
      return null
    },
    getScrollContainer: () => scrollRef.current,
  })
  const { drag, ghostRef } = dnd
  const getHandleProps: HandlePropsFn = (task) => dnd.getHandleProps(task)
  const getCardPointerProps: CardPropsFn = (task) => dnd.getCardPointerProps(task)

  // Open the ledger an hour and a half before now, so the present is in view.
  useEffect(() => {
    const scroller = scrollRef.current
    if (!scroller) return
    const target = Math.max(DAY_START, Math.min(minuteOfDay(Date.now()) - 90, 8 * 60))
    scroller.scrollTop = (target - DAY_START) * PX
  }, [])

  const dragged = drag ? tide.getTask(drag.taskId) : undefined

  return (
    <div className={styles.today}>
      <NowReading onEdit={onEdit} />

      <section
        ref={indexRef}
        className={styles.index}
        aria-labelledby="bs-index-title"
        data-over={drag?.target?.kind === "tray" && dragged?.startMin !== null ? "" : undefined}
      >
        <h2 id="bs-index-title" className={styles.columnHead}>
          <span>Index</span>
          <small>Unscheduled · {tide.unscheduled.length}</small>
        </h2>
        <p className={styles.columnDeck}>
          Drag a story onto the day by its grip, or focus the grip and press Space.
        </p>
        {tide.unscheduled.length === 0 ? (
          <p className={styles.indexEmpty}>Every story has a place. The index is clear.</p>
        ) : (
          <ol className={styles.indexList}>
            {tide.unscheduled.map((task, i) => (
              <li
                key={task.id}
                className={styles.indexItem}
                data-done={task.done ? "" : undefined}
                data-dragging={drag?.taskId === task.id ? "" : undefined}
                {...getCardPointerProps(task)}
              >
                <span className={styles.indexNumber} aria-hidden="true">
                  {i + 1}
                </span>
                <button type="button" className={styles.grip} aria-label={`Move ${task.title}`} {...getHandleProps(task)}>
                  <IconGripVertical size={16} stroke={1.5} aria-hidden="true" />
                </button>
                <div className={styles.indexBody}>
                  <button type="button" className={styles.headlineButton} data-edit-id={task.id} onClick={() => onEdit(task.id)}>
                    {task.title}
                  </button>
                  <span className={styles.meta}>
                    {TAG_LABEL[task.tag]} · {formatDuration(task.durationMin)}
                  </span>
                </div>
                <DoneBox task={task} />
                <FocusButton task={task} />
              </li>
            ))}
          </ol>
        )}
        <AddStory />
      </section>

      <section className={styles.day} aria-labelledby="bs-day-title">
        <h2 id="bs-day-title" className={styles.columnHead} tabIndex={-1}>
          <span>The Day</span>
          <small>{tide.scheduled.length} stories placed</small>
        </h2>
        <div ref={scrollRef} className={styles.ledgerScroll}>
          <Ledger
            canvasRef={canvasRef}
            onEdit={onEdit}
            dragTaskId={drag?.taskId ?? null}
            preview={
              drag?.target?.kind === "timeline" && dragged
                ? { minute: drag.target.minute, task: dragged }
                : null
            }
            getHandleProps={getHandleProps}
            getCardPointerProps={getCardPointerProps}
          />
        </div>
      </section>

      {drag?.mode === "pointer" && dragged ? (
        <div ref={ghostRef} className={styles.ghost} aria-hidden="true">
          <div className={styles.ghostSlip}>
            <span className={styles.kicker}>{TAG_LABEL[dragged.tag]}</span>
            <span className={styles.ghostTitle}>{dragged.title}</span>
            <span className={styles.meta}>
              {drag.target?.kind === "timeline"
                ? formatSpan(drag.target.minute, drag.target.minute + dragged.durationMin)
                : drag.target?.kind === "tray"
                  ? "Back to the index"
                  : formatDuration(dragged.durationMin)}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  )
}


function Ledger({
  canvasRef,
  onEdit,
  dragTaskId,
  preview,
  getHandleProps,
  getCardPointerProps,
}: {
  readonly canvasRef: RefObject<HTMLOListElement | null>
  readonly onEdit: (id: string) => void
  readonly dragTaskId: string | null
  readonly preview: { readonly minute: number; readonly task: Task } | null
  readonly getHandleProps: HandlePropsFn
  readonly getCardPointerProps: CardPropsFn
}) {
  const tide = useTide()
  const now = useNow(5000)
  const nowMin = now === null ? null : minuteOfDay(now)
  const lanes = layoutLanes(tide.tasks)
  const focus = tide.focus
  const height = (DAY_END - DAY_START) * PX

  return (
    <div className={styles.ledger} style={{ height }}>
      <div className={styles.hours} aria-hidden="true">
        {HOURS.map((hour) => (
          <div key={hour} className={styles.hour} style={{ top: (hour * 60 - DAY_START) * PX }}>
            <span className={styles.hourNumeral}>{formatHour(hour).split(" ")[0]}</span>
            <span className={styles.hourSuffix}>{hour < 12 ? "am" : "pm"}</span>
          </div>
        ))}
      </div>

      <div className={styles.segments} aria-hidden="true">
        {tide.segments.map((segment) => (
          <span
            key={`${segment.taskId}-${segment.startMin}`}
            className={styles.segment}
            style={{
              top: (segment.startMin - DAY_START) * PX,
              height: Math.max(2, (segment.endMin - segment.startMin) * PX),
            }}
          />
        ))}
        {focus?.status === "running" && focus.segmentStartMin !== null && nowMin !== null ? (
          <span
            className={`${styles.segment} ${styles.segmentLive}`}
            style={{
              top: (focus.segmentStartMin - DAY_START) * PX,
              height: Math.max(3, (nowMin - focus.segmentStartMin) * PX),
            }}
          />
        ) : null}
      </div>

      <ol ref={canvasRef} className={styles.canvas} aria-label="Today’s schedule, in time order">
        {lanes.map(({ task, lane, lanes: count }) => {
          const top = ((task.startMin ?? DAY_START) - DAY_START) * PX
          const h = Math.max(task.durationMin * PX, 26)
          const size = h < 44 ? "s" : h < 92 ? "m" : "l"
          const active = focus?.taskId === task.id
          return (
            <li
              key={task.id}
              className={styles.entry}
              data-size={size}
              data-done={task.done ? "" : undefined}
              data-active={active ? "" : undefined}
              data-dragging={dragTaskId === task.id ? "" : undefined}
              style={{
                transform: `translateY(${top}px)`,
                height: h,
                left: `calc(${(lane / count) * 100}% )`,
                width: `calc(${100 / count}% - 6px)`,
              }}
              {...getCardPointerProps(task)}
            >
              <span key={task.startMin} className={styles.landing} aria-hidden="true" />
              <button type="button" className={styles.grip} aria-label={`Move ${task.title}`} {...getHandleProps(task)}>
                <IconGripVertical size={16} stroke={1.5} aria-hidden="true" />
              </button>
              <div className={styles.entryBody}>
                <span className={styles.kicker}>
                  {TAG_LABEL[task.tag]}
                  <span className={styles.kickerTime}>
                    {formatSpan(task.startMin ?? 0, (task.startMin ?? 0) + task.durationMin)}
                  </span>
                </span>
                <button type="button" className={styles.headlineButton} data-edit-id={task.id} onClick={() => onEdit(task.id)}>
                  {task.title}
                </button>
                {size === "l" && task.notes ? <p className={styles.deck}>{task.notes}</p> : null}
              </div>
              <div className={styles.entryTools}>
                <DoneBox task={task} />
                <FocusButton task={task} />
              </div>
              <EntryProgress task={task} />
            </li>
          )
        })}
      </ol>

      {preview ? (
        <div
          data-drag-preview=""
          className={styles.preview}
          style={{
            transform: `translateY(${(preview.minute - DAY_START) * PX}px)`,
            height: Math.max(preview.task.durationMin * PX, 26),
          }}
          aria-hidden="true"
        >
          <span>{formatSpan(preview.minute, preview.minute + preview.task.durationMin)}</span>
        </div>
      ) : null}

      {nowMin !== null && nowMin >= DAY_START && nowMin <= DAY_END ? (
        <div className={styles.now} style={{ transform: `translateY(${(nowMin - DAY_START) * PX}px)` }}>
          <span className={styles.nowLabel}>
            <span className={styles.srOnly}>Now, </span>
            {formatClock(nowMin)}
          </span>
        </div>
      ) : null}
    </div>
  )
}

function EntryProgress({ task }: { readonly task: Task }) {
  const tide = useTide()
  const active = tide.focus?.taskId === task.id
  const now = useNow(active ? 1000 : 60_000)
  const progress = taskProgress(task, tide.focus, now)
  if (progress <= 0) return null
  return (
    <span className={styles.entryProgress} aria-hidden="true">
      <span style={{ transform: `scaleX(${progress})` }} />
    </span>
  )
}

function DoneBox({ task }: { readonly task: Task }) {
  const tide = useTide()
  return (
    <Checkbox.Root
      className={styles.check}
      checked={task.done}
      onCheckedChange={() => {
        tide.toggleDone(task.id)
        tide.announce(task.done ? `${task.title} reopened.` : `${task.title} marked done.`)
      }}
      aria-label={`${task.title} done`}
    >
      <Checkbox.Indicator className={styles.checkMark}>
        <IconCheck size={13} stroke={2.5} aria-hidden="true" />
      </Checkbox.Indicator>
    </Checkbox.Root>
  )
}

function FocusButton({ task }: { readonly task: Task }) {
  const tide = useTide()
  const focus = tide.focus
  const mine = focus?.taskId === task.id
  if (mine && focus.status === "running") {
    return (
      <button
        type="button"
        className={styles.iconButton}
        data-live=""
        aria-label={`Pause focus on ${task.title}`}
        onClick={() => {
          tide.pauseFocus()
          tide.announce(`Focus paused on ${task.title}.`)
        }}
      >
        <IconPlayerPauseFilled size={13} aria-hidden="true" />
      </button>
    )
  }
  return (
    <button
      type="button"
      className={styles.iconButton}
      aria-label={mine ? `Resume focus on ${task.title}` : `Start focus on ${task.title}`}
      disabled={task.done}
      onClick={() => {
        if (mine) {
          tide.resumeFocus()
          tide.announce(`Focus resumed on ${task.title}.`)
        } else startFocus(tide, task)
      }}
    >
      <IconPlayerPlayFilled size={13} aria-hidden="true" />
    </button>
  )
}

function NowReading({ onEdit }: { readonly onEdit: (id: string) => void }) {
  const tide = useTide()
  const now = useNow(1000)
  const focus = tide.focus
  const task = focus ? tide.getTask(focus.taskId) : undefined

  if (!focus || !task) {
    const nowMin = now === null ? DAY_START : minuteOfDay(now)
    const upcoming =
      tide.scheduled.find((t) => !t.done && (t.startMin ?? 0) + t.durationMin > nowMin) ??
      tide.scheduled.find((t) => !t.done) ??
      tide.unscheduled.find((t) => !t.done)
    return (
      <aside className={styles.reading} aria-labelledby="bs-reading-title">
        <h2 id="bs-reading-title" className={styles.columnHead}>
          <span>Now Reading</span>
          <small>The press is idle</small>
        </h2>
        <p className={styles.readingIdle}>Nothing on the press.</p>
        {upcoming ? (
          <div className={styles.upNext}>
            <span className={styles.kicker}>Up next · {TAG_LABEL[upcoming.tag]}</span>
            <button type="button" className={styles.upNextTitle} data-edit-id={upcoming.id} onClick={() => onEdit(upcoming.id)}>
              {upcoming.title}
            </button>
            <span className={styles.meta}>
              {upcoming.startMin === null
                ? `In the index · ${formatDuration(upcoming.durationMin)}`
                : formatSpan(upcoming.startMin, upcoming.startMin + upcoming.durationMin)}
            </span>
            <button type="button" className={styles.pressButton} onClick={() => startFocus(tide, upcoming)}>
              <IconPlayerPlayFilled size={14} aria-hidden="true" />
              Start focus
            </button>
          </div>
        ) : (
          <p className={styles.columnDeck}>Every story is filed. Add one to the index to begin.</p>
        )}
      </aside>
    )
  }

  const remaining = taskRemainingMs(task, focus, now)
  const over = remaining < 0
  const progress = taskProgress(task, focus, now)
  const session = sessionElapsedMs(focus, now)
  const running = focus.status === "running"

  return (
    <aside className={styles.reading} data-live={running ? "" : undefined} aria-labelledby="bs-reading-title">
      <h2 id="bs-reading-title" className={styles.columnHead}>
        <span>Now Reading</span>
        <small className={styles.liveTag}>{running ? "On the press" : "Paused"}</small>
      </h2>
      <span className={styles.kicker}>{TAG_LABEL[task.tag]}</span>
      <p className={styles.readingTitle}>{task.title}</p>
      <p className={styles.countdown} role="timer" aria-label={`${speakTimer(remaining)} ${over ? "over" : "left"}`}>
        <span className={styles.countdownDigits}>{formatTimer(Math.abs(remaining))}</span>
        <span className={styles.countdownUnit}>{over ? "over the plan" : "left of the plan"}</span>
      </p>
      <div className={styles.rule} aria-hidden="true">
        <span style={{ transform: `scaleX(${progress})` }} />
      </div>
      <dl className={styles.readingFacts}>
        <div>
          <dt>This sitting</dt>
          <dd>{formatTimer(session)}</dd>
        </div>
        <div>
          <dt>Banked</dt>
          <dd>{formatDuration(taskFocusedMs(task, focus, now) / 60_000)}</dd>
        </div>
        <div>
          <dt>Planned</dt>
          <dd>{formatDuration(task.durationMin)}</dd>
        </div>
      </dl>
      <div className={styles.pressRow}>
        {running ? (
          <button
            type="button"
            className={styles.pressButton}
            onClick={() => {
              tide.pauseFocus()
              tide.announce(`Paused. ${speakTimer(remaining)} ${over ? "over" : "left"}.`)
            }}
          >
            <IconPlayerPauseFilled size={14} aria-hidden="true" />
            Pause
          </button>
        ) : (
          <button
            type="button"
            className={styles.pressButton}
            onClick={() => {
              tide.resumeFocus()
              tide.announce(`Focus resumed on ${task.title}.`)
            }}
          >
            <IconPlayerPlayFilled size={14} aria-hidden="true" />
            Resume
          </button>
        )}
        <button
          type="button"
          className={`${styles.pressButton} ${styles.pressQuiet}`}
          onClick={() => {
            tide.stopFocus()
            tide.announce(`Focus stopped. ${speakTimer(session)} banked on ${task.title}.`)
          }}
        >
          <IconPlayerStopFilled size={14} aria-hidden="true" />
          Stop
        </button>
        <button
          type="button"
          className={`${styles.pressButton} ${styles.pressQuiet}`}
          onClick={() => {
            tide.toggleDone(task.id)
            tide.announce(`${task.title} marked done. Focus stopped.`)
          }}
        >
          <IconCheck size={14} aria-hidden="true" />
          Done
        </button>
      </div>
    </aside>
  )
}
