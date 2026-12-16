"use client"

import {
  IconChevronLeft,
  IconChevronRight,
  IconFlag3Filled,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
} from "@tabler/icons-react"
import { type CSSProperties, useId, useRef } from "react"

import {
  findTask,
  focusedMs,
  formatClock,
  formatDuration,
  formatDurationShort,
  layoutLanes,
  minuteOfDay,
  scheduledTasks,
  sessionMs,
  type Task,
  useNow,
  usePrefersReducedMotion,
  visuallyHidden,
} from "../../../lib/tide"
import { useQuest } from "./context"
import { KindGlyph } from "./glyphs"
import { blockName } from "./model"
import s from "./quest.module.css"
import { QuestMenu } from "./quest-menu"

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
const MAX_LANES = 3

const pad = (value: number) => String(value).padStart(2, "0")
const vars = (values: Record<string, number>) => values as CSSProperties

export function Track() {
  const { state, placement, trackRef, contentRef, jumpToNow } = useQuest()
  const reduced = usePrefersReducedMotion()
  const now = useNow("second")
  const headingId = useId()

  const nowMin = now === null ? null : minuteOfDay(now)
  const scheduled = scheduledTasks(state)
  const lanes = layoutLanes(
    scheduled.map((task) => ({ id: task.id, start: task.start ?? 0, duration: task.duration })),
  )
  const live = placement.placement
  const preview = live && (live.mode === "keyboard" || live.overTimeline) ? live : null
  const previewTask = preview ? findTask(state, preview.taskId) : undefined
  const { timer } = state
  const liveTrail =
    timer.status !== "idle" && timer.sessionStartMin !== null
      ? { start: timer.sessionStartMin, length: sessionMs(timer, now) / 60_000 }
      : null

  const scrollBy = (direction: number) => {
    const track = trackRef.current
    if (!track) return
    track.scrollBy({ left: direction * track.clientWidth * 0.7, behavior: reduced ? "instant" : "smooth" })
  }

  return (
    <section className={s.trackSection} aria-labelledby={headingId}>
      <div className={s.sectionHead}>
        <h2 id={headingId} className={s.h2}>
          Today’s track
        </h2>
        <p className={s.sectionNote}>
          {scheduled.length === 0
            ? "Nothing placed yet. Drag a quest from the board."
            : `${scheduled.length} quests placed. Drag a block to move it.`}
        </p>
        <div className={s.trackNav}>
          <button type="button" className={`${s.btn} ${s.btnSmall}`} onClick={() => scrollBy(-1)}>
            <IconChevronLeft aria-hidden="true" size={18} stroke={3} />
            <span className={s.navText}>Earlier</span>
          </button>
          <button type="button" className={`${s.btn} ${s.btnSmall}`} onClick={() => scrollBy(1)}>
            <span className={s.navText}>Later</span>
            <IconChevronRight aria-hidden="true" size={18} stroke={3} />
          </button>
          <button type="button" className={`${s.btn} ${s.btnSmall} ${s.btnGum}`} onClick={() => jumpToNow()}>
            <IconFlag3Filled aria-hidden="true" size={18} />
            Jump to now
          </button>
        </div>
      </div>

      <div ref={trackRef} className={s.trackScroll} data-track-scroll="">
        <div ref={contentRef} className={s.trackContent}>
          <div className={s.ruler} aria-hidden="true">
            {HOURS.map((hour) => (
              <span key={hour} className={s.hour} data-night={hour < 6 || hour >= 23 || undefined}>
                {pad(hour)}:00
              </span>
            ))}
          </div>

          <div className={s.play}>
            <div className={s.night} style={vars({ "--s": 0, "--d": 360 })} aria-hidden="true" />
            <div className={s.night} style={vars({ "--s": 1380, "--d": 60 })} aria-hidden="true" />
            <div className={s.ticks} aria-hidden="true" />

            {preview && previewTask ? (
              <div
                className={s.preview}
                data-kind={previewTask.tag}
                style={vars({ "--s": preview.minute, "--d": preview.duration })}
                aria-hidden="true"
              >
                <span className={s.previewTag}>
                  {formatClock(preview.minute)}–{formatClock(preview.minute + preview.duration)}
                </span>
              </div>
            ) : null}

            <ol className={s.blocks} aria-label="Quests on the track">
              {scheduled.map((task) => (
                <QuestBlock
                  key={task.id}
                  task={task}
                  lane={Math.min(MAX_LANES - 1, lanes.get(task.id)?.lane ?? 0)}
                  laneCount={Math.min(MAX_LANES, lanes.get(task.id)?.lanes ?? 1)}
                  now={now}
                />
              ))}
            </ol>

            {nowMin === null ? null : (
              <div className={s.now} style={vars({ "--m": nowMin })} aria-hidden="true">
                <span className={s.flag}>{formatClock(Math.floor(nowMin))}</span>
              </div>
            )}
          </div>

          <div className={s.ground}>
            {state.sessions.length > 0 ? (
              <ul className={s.trail} aria-label="Finished focus sessions">
                {state.sessions.map((session) => {
                  const task = findTask(state, session.taskId)
                  return (
                    <li
                      key={session.id}
                      className={s.trailBit}
                      style={vars({ "--s": session.startMin, "--d": Math.max(1, session.seconds / 60) })}
                    >
                      <span style={visuallyHidden}>
                        {task?.title ?? "Removed quest"}: {formatDuration(session.seconds / 60)} of focus from{" "}
                        {formatClock(session.startMin)}
                      </span>
                    </li>
                  )
                })}
              </ul>
            ) : null}
            {liveTrail ? (
              <div
                className={s.trailLive}
                style={vars({ "--s": liveTrail.start, "--d": Math.max(1, liveTrail.length) })}
                aria-hidden="true"
              />
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}

function QuestBlock({
  task,
  lane,
  laneCount,
  now,
}: {
  readonly task: Task
  readonly lane: number
  readonly laneCount: number
  readonly now: number | null
}) {
  const quest = useQuest()
  const anchorRef = useRef<HTMLDivElement>(null)
  const { timer } = quest.state
  const timed = timer.taskId === task.id
  const plan = task.duration * 60_000
  const focused = focusedMs(task, timer, now)
  const left = plan - focused
  const start = task.start ?? 0
  const narrow = task.duration < 30 ? "tiny" : task.duration < 60 ? "small" : undefined
  const pop = quest.pop?.id === task.id ? quest.pop : null
  const lifted = quest.placement.placement?.taskId === task.id

  // A quest alone in its cluster fills the whole lane area, so it has room for the full story.
  const tall = laneCount === 1
  let meta =
    narrow && !tall ? formatClock(start) : `${formatClock(start)}–${formatClock(start + task.duration)}`
  if (timed) {
    meta =
      left >= 0
        ? `${formatDurationShort(left / 60_000)}${narrow && !tall ? "" : " left"}`
        : `${formatDurationShort(-left / 60_000)} over`
  } else if (task.done && !tall) meta = `+${task.duration} XP`

  return (
    <li
      className={s.blockWrap}
      style={vars({ "--s": start, "--d": task.duration, "--lane": lane, "--lanes": laneCount })}
      data-kind={task.tag}
      data-done={task.done || undefined}
      data-timed={timed ? timer.status : undefined}
      data-over={(timed && left < 0) || undefined}
      data-narrow={narrow}
      data-lanes={laneCount}
      data-lifted={lifted || undefined}
    >
      <div
        ref={anchorRef}
        className={s.lift}
        data-dropped={quest.placed === task.id || undefined}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) quest.clearPlaced()
        }}
      >
        <div className={s.block} data-flash={pop ? "" : undefined}>
          <button
            type="button"
            className={s.blockHandle}
            {...quest.placement.handleProps(task.id)}
            aria-label={blockName(task, timer, now)}
            aria-describedby={quest.instructionsId}
            onClick={() => quest.setMenuFor(task.id)}
          >
            <span className={s.blockTop}>
              <KindGlyph tag={task.tag} size={14} className={s.blockGlyph} />
              <span className={s.blockTitle}>{task.title}</span>
            </span>
            <span className={s.blockMeta}>
              {timed ? (
                timer.status === "running" ? (
                  <IconPlayerPlayFilled aria-hidden="true" size={12} />
                ) : (
                  <IconPlayerPauseFilled aria-hidden="true" size={12} />
                )
              ) : null}
              {meta}
            </span>
            {tall ? (
              <span className={s.blockXp}>
                {task.done ? "+" : ""}
                {task.duration} XP
              </span>
            ) : null}
            <span className={s.blockBar} aria-hidden="true">
              <span style={{ transform: `scaleX(${Math.min(1, focused / plan)})` }} />
            </span>
          </button>
        </div>
      </div>
      <QuestMenu task={task} anchor={anchorRef} triggerClassName={s.blockMenu} />
      {pop ? (
        <span key={pop.n} className={s.pop} onAnimationEnd={() => quest.clearPop(pop.n)} aria-hidden="true">
          +{pop.xp} XP
        </span>
      ) : null}
    </li>
  )
}
