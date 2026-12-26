"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Progress } from "@base-ui/react/progress"
import { Switch } from "@base-ui/react/switch"
import {
  IconArrowsHorizontal,
  IconCalendarPlus,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconGripVertical,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRippleDown,
  IconRotate,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, type ReactNode, type RefObject, useLayoutEffect, useRef } from "react"

import { CategoryIcon } from "../../../tide/category-icon"
import { glide } from "../../../tide/change-view"
import { type CategoryId, categoryName, TODAY } from "../../../tide/data"
import { Notices } from "../../../tide/notices"
import { placementProps, type Planner, type Task, usePlanner } from "../../../tide/planner"
import { TaskEditor } from "../../../tide/task-editor"
import {
  clock,
  countdown,
  DAY_END,
  DAY_START,
  dayShare,
  duration,
  HOURS,
  share,
  span,
  spokenSpan,
} from "../../../tide/time"
import { Tip } from "../../../tide/tip"
import { useTaskDrag } from "../../../tide/use-task-drag"
import { WeekSheet } from "./week-sheet"

import styles from "./river.module.css"

type Drag = ReturnType<typeof useTaskDrag>

const Mark = ({ category }: { readonly category: CategoryId }) => (
  <span className={styles.mark} data-category={category}>
    <CategoryIcon category={category} size={16} />
  </span>
)

/** Vision 2: the day as a river that moves sideways, with the tide coming in over it. */
export function River() {
  const planner = usePlanner()
  const track = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)
  const { totals, now, running, timerTask } = planner

  const drag = useTaskDrag({
    planner,
    home: shelf,
    scroller,
    locate: (x, y) => {
      const rect = track.current?.getBoundingClientRect()
      const seen = scroller.current?.getBoundingClientRect()
      if (rect === undefined || seen === undefined) return null
      if (x < seen.left || x > seen.right || y < seen.top || y > seen.bottom) return null
      return DAY_START + ((x - rect.left) / rect.width) * (DAY_END - DAY_START)
    },
  })

  const toNow = (instant: boolean) => {
    const box = scroller.current
    if (box === null) return
    const left = dayShare(now) * box.scrollWidth - box.clientWidth * 0.4
    if (instant) box.scrollTo({ left, behavior: "instant" })
    else glide(box, { left })
  }
  const drift = (by: number) => {
    const box = scroller.current
    if (box !== null) glide(box, { left: box.scrollLeft + by * box.clientWidth * 0.6 })
  }
  // The river opens at the present moment, before it is painted.
  useLayoutEffect(() => {
    toNow(true)
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  return (
    <div className={styles.page} data-vision="2">
      <header className={styles.header}>
        <div>
          <h1 className={styles.date}>
            {TODAY.weekday}, {TODAY.day} {TODAY.month}
          </h1>
          <Progress.Root
            className={styles.dayProgress}
            value={Math.round(share(totals.focused, totals.planned) * 100)}
            aria-label="The day’s plan focused so far"
          >
            <Progress.Track className={styles.dayTrack}>
              <i style={{ transform: `scaleX(${share(totals.focused, totals.planned)})` }} />
            </Progress.Track>
          </Progress.Root>
          <p className={styles.dayNote}>
            {duration(totals.focused)} focused of {duration(totals.planned)} planned, {totals.done}{" "}
            of {totals.tasks} tasks done
          </p>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.outline} onClick={planner.add}>
            <IconPlus size={18} aria-hidden="true" />
            Add a task
          </button>
          <Dialog.Root>
            <Dialog.Trigger className={styles.outline}>
              <IconRippleDown size={18} aria-hidden="true" />
              Weekly review
            </Dialog.Trigger>
            <WeekSheet />
          </Dialog.Root>
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.river} aria-labelledby="river-title">
          <div className={styles.riverHead}>
            <h2 id="river-title" tabIndex={-1} data-fallback="">
              The day
            </h2>
            <div className={styles.drift}>
              <button type="button" className={styles.soft} onClick={() => drift(-1)}>
                <IconChevronLeft size={18} aria-hidden="true" />
                Earlier
              </button>
              <button type="button" className={styles.soft} onClick={() => toNow(false)}>
                Now
              </button>
              <button type="button" className={styles.soft} onClick={() => drift(1)}>
                Later
                <IconChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
          <Band planner={planner} drag={drag} track={track} scroller={scroller} />
          <ActionRow planner={planner} />
        </section>

        <div className={styles.lower}>
          <Shelf planner={planner} drag={drag} home={shelf} />
          <FocusCard planner={planner} />
        </div>
      </main>

      {timerTask === undefined ? null : (
        <aside className={styles.pocket} aria-label="Timer">
          <span className={styles.pocketTime}>
            {countdown(timerTask.minutes - timerTask.focused)}
          </span>
          <span className={styles.pocketTitle}>{timerTask.title}</span>
          <Tip
            label={running ? "Pause the timer" : "Resume the timer"}
            className={styles.pocketButton}
            popup={styles.tip}
            onClick={() => (running ? planner.pause() : planner.start(timerTask.id))}
          >
            {running ? <IconPlayerPauseFilled size={20} /> : <IconPlayerPlayFilled size={20} />}
          </Tip>
        </aside>
      )}

      {drag.task === undefined ? null : (
        <div
          className={styles.ghost}
          data-category={drag.task.category}
          ref={drag.ghost}
          aria-hidden="true"
        >
          <CategoryIcon category={drag.task.category} />
          {drag.task.title}
          <span>{drag.overHome ? "back to the shelf" : duration(drag.task.minutes)}</span>
        </div>
      )}
      <TaskEditor planner={planner} styles={styles} mark={(id) => <Mark category={id} />} />
      <Notices planner={planner} styles={styles} />
    </div>
  )
}

const along = (start: number, minutes: number): CSSProperties => ({
  left: `${dayShare(start) * 100}%`,
  width: `${(minutes / (DAY_END - DAY_START)) * 100}%`,
})

/** The length of one wave. The drawing is one wave wider than a drift, so it has no seam. */
const WAVE = 160

/** The bank above a line of waves, drawn from the right end back to the left. */
const waves = (crests: number, middle: number, swing: number) => {
  const half = (sign: number) =>
    `c${-WAVE * 0.18} ${sign * swing} ${-WAVE * 0.32} ${sign * swing} ${-WAVE / 2} 0`
  return `M0 0H${crests * WAVE}V${middle}${(half(1) + half(-1)).repeat(crests)}Z`
}

const BANK = waves(17, 9, 9)

function Band({
  planner,
  drag,
  track,
  scroller,
}: {
  readonly planner: Planner
  readonly drag: Drag
  readonly track: RefObject<HTMLDivElement | null>
  readonly scroller: RefObject<HTMLDivElement | null>
}) {
  const { now, preview, previewTask, conflict, sessions } = planner
  return (
    <div className={styles.band}>
      <div className={styles.scroller} ref={scroller}>
        <div className={styles.track} ref={track}>
          <div className={styles.waters} aria-hidden="true">
            <i className={styles.passed} style={{ transform: `scaleX(${dayShare(now)})` }} />
            {sessions.map(({ taskId, from, to }) => (
              <i
                key={`${taskId}-${from}`}
                className={styles.session}
                style={along(from, to - from)}
              />
            ))}
          </div>
          {HOURS.map((hour) => (
            <span
              key={hour}
              className={styles.hour}
              style={{ left: `${dayShare(hour * 60) * 100}%` }}
              aria-hidden="true"
            >
              {clock(hour * 60)}
            </span>
          ))}
          <div className={styles.now} style={{ left: `${dayShare(now) * 100}%` }}>
            <span>
              <span className="unseen">Now </span>
              {clock(now)}
            </span>
          </div>
          <ol className={styles.blocks}>
            {planner.scheduled.map((task) => (
              <Block key={`${task.id}-${task.start}`} task={task} planner={planner} drag={drag} />
            ))}
          </ol>
          {preview === null || previewTask === undefined ? null : (
            <div
              className={styles.preview}
              style={along(preview.start, previewTask.minutes)}
              data-blocked={conflict === undefined ? undefined : ""}
              {...placementProps(planner)}
            >
              <span>
                {conflict === undefined
                  ? span(preview.start, previewTask.minutes)
                  : `Overlaps ${conflict.title}`}
              </span>
            </div>
          )}
        </div>
      </div>
      <svg className={styles.waveTop} viewBox="0 0 2720 18" aria-hidden="true">
        <path d={BANK} />
        <path d={BANK} />
      </svg>
      <svg className={styles.waveBottom} viewBox="0 0 2720 18" aria-hidden="true">
        <path d={BANK} />
        <path d={BANK} />
      </svg>
    </div>
  )
}

function Block({
  task,
  planner,
  drag,
}: {
  readonly task: Task & { readonly start: number }
  readonly planner: Planner
  readonly drag: Drag
}) {
  return (
    <li
      className={styles.block}
      style={
        {
          ...along(task.start, task.minutes),
          "--part": share(task.focused, task.minutes),
          "--tick": `${planner.tickMs}ms`,
        } as CSSProperties
      }
      data-category={task.category}
      data-tiny={task.minutes <= 15 ? "" : undefined}
      data-slim={task.minutes === 30 ? "" : undefined}
      data-active={planner.timerTask?.id === task.id ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-held={drag.task?.id === task.id ? "" : undefined}
      onPointerDown={(event) => drag.grab(event, task)}
    >
      <button
        type="button"
        className={styles.blockButton}
        data-task={task.id}
        aria-pressed={planner.selectedId === task.id}
        onClick={() => planner.select(planner.selectedId === task.id ? null : task.id)}
      >
        <span className={styles.blockIcon}>
          {task.done ? (
            <IconCheck size={18} stroke={2.25} aria-hidden="true" />
          ) : (
            <CategoryIcon category={task.category} />
          )}
        </span>
        <span className={styles.blockTitle}>{task.title}</span>
        <span className="unseen">
          , {categoryName(task.category)}, {spokenSpan(task.start, task.minutes)}
          {task.done ? ", done" : ""}
        </span>
      </button>
    </li>
  )
}

function ActionRow({ planner }: { readonly planner: Planner }) {
  const { selected, preview, previewTask, conflict, timer } = planner
  if (preview?.via === "keys" && previewTask !== undefined)
    return (
      <fieldset className={styles.actions} aria-label="Place the task">
        <p className={styles.actionsName}>
          <strong>{previewTask.title}</strong>
          {conflict === undefined
            ? span(preview.start, previewTask.minutes)
            : `Overlaps ${conflict.title}`}
        </p>
        <div className={styles.actionList} data-count="4">
          <RowButton name="Earlier" icon={<IconChevronLeft />} onClick={() => planner.nudge(-15)} />
          <RowButton name="Later" icon={<IconChevronRight />} onClick={() => planner.nudge(15)} />
          <RowButton name="Cancel" icon={<IconRotate />} onClick={planner.cancel} />
          <RowButton
            name="Put it here"
            icon={<IconCheck />}
            strong
            disabled={conflict !== undefined}
            onClick={planner.confirm}
          />
        </div>
      </fieldset>
    )
  if (selected === undefined)
    return (
      <div className={styles.actions}>
        <p className={styles.actionsHint}>Choose a task to start, move or change it.</p>
      </div>
    )
  const active = timer?.taskId === selected.id && timer.status === "running"
  return (
    <fieldset className={styles.actions} aria-label={`Actions for ${selected.title}`}>
      <p className={styles.actionsName}>
        <strong>{selected.title}</strong>
        {selected.start === null ? "On the shelf" : span(selected.start, selected.minutes)}
      </p>
      <div className={styles.actionList}>
        <RowButton
          name={selected.done ? "Not done" : "Done"}
          icon={selected.done ? <IconRotate /> : <IconCheck />}
          onClick={() => planner.toggleDone(selected.id)}
        />
        <RowButton
          name={active ? "Pause" : "Start focus"}
          icon={active ? <IconPlayerPauseFilled /> : <IconPlayerPlayFilled />}
          disabled={selected.done}
          onClick={() => (active ? planner.pause() : planner.start(selected.id))}
        />
        <RowButton
          name={selected.start === null ? "Schedule" : "Move"}
          icon={selected.start === null ? <IconCalendarPlus /> : <IconArrowsHorizontal />}
          onClick={() => planner.beginPlacing(selected.id)}
        />
        <RowButton
          name="Back to shelf"
          icon={<IconRippleDown />}
          disabled={selected.start === null}
          onClick={() => planner.unschedule(selected.id)}
        />
        <RowButton name="Edit" icon={<IconPencil />} onClick={() => planner.edit(selected.id)} />
        <RowButton name="Remove" icon={<IconTrash />} onClick={() => planner.remove(selected.id)} />
      </div>
    </fieldset>
  )
}

function RowButton({
  name,
  icon,
  onClick,
  disabled = false,
  strong = false,
}: {
  readonly name: string
  readonly icon: ReactNode
  readonly onClick: () => void
  readonly disabled?: boolean
  readonly strong?: boolean
}) {
  return (
    <button
      type="button"
      className={strong ? styles.rowStrong : styles.rowButton}
      disabled={disabled}
      onClick={onClick}
    >
      <span aria-hidden="true">{icon}</span>
      {name}
    </button>
  )
}

function Shelf({
  planner,
  drag,
  home,
}: {
  readonly planner: Planner
  readonly drag: Drag
  readonly home: RefObject<HTMLElement | null>
}) {
  return (
    <section
      ref={home}
      className={styles.shelf}
      aria-labelledby="shelf-title"
      data-target={drag.overHome ? "" : undefined}
    >
      <h2 id="shelf-title">On the shelf</h2>
      {planner.waiting.length === 0 ? (
        <p className={styles.empty}>
          The shelf is empty. Every task is afloat, or add another one.
        </p>
      ) : (
        <ul className={styles.chips}>
          {planner.waiting.map((task) => (
            <li
              key={task.id}
              className={styles.chip}
              data-held={drag.task?.id === task.id ? "" : undefined}
              data-selected={planner.selectedId === task.id ? "" : undefined}
              data-category={task.category}
              onPointerDown={(event) => drag.grab(event, task)}
            >
              <span
                className={styles.grip}
                data-grip=""
                onPointerDown={(event) => {
                  event.stopPropagation()
                  drag.grab(event, task)
                }}
              >
                <IconGripVertical size={16} aria-hidden="true" />
              </span>
              <button
                type="button"
                className={styles.chipName}
                data-task={task.id}
                data-done={task.done ? "" : undefined}
                aria-pressed={planner.selectedId === task.id}
                onClick={() => planner.select(task.id)}
              >
                <CategoryIcon category={task.category} />
                <span>
                  {task.title}
                  <span className="unseen">, {categoryName(task.category)}</span>
                </span>
                <span className={styles.chipLength}>{duration(task.minutes)}</span>
              </button>
              <Tip
                label={`Schedule ${task.title}`}
                className={styles.chipButton}
                popup={styles.tip}
                onClick={() => planner.beginPlacing(task.id)}
              >
                <IconCalendarPlus size={18} aria-hidden="true" />
              </Tip>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function FocusCard({ planner }: { readonly planner: Planner }) {
  const { focus: task, timer, running, tickMs } = planner
  const status = timer?.status
  if (task === undefined)
    return (
      <section className={styles.focus} aria-labelledby="focus-title">
        <h2 id="focus-title">Focus</h2>
        <p className={styles.empty}>Choose a task and let the water in.</p>
      </section>
    )
  const part = share(task.focused, task.minutes)
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <div className={styles.focusHead}>
        <h2 id="focus-title">Focus</h2>
        <label className={styles.fast} htmlFor="fast-clock">
          Fast clock 60×
          <Switch.Root
            id="fast-clock"
            className={styles.switch}
            checked={planner.fast}
            onCheckedChange={planner.setFast}
          >
            <Switch.Thumb className={styles.thumb} />
          </Switch.Root>
        </label>
      </div>
      <div className={styles.focusBody}>
        <div className={styles.focusTask}>
          <h3>{task.title}</h3>
          <p>
            <Mark category={task.category} />
            {task.start === null
              ? `${duration(task.minutes)}, on the shelf`
              : `${span(task.start, task.minutes)}, ${duration(task.minutes)}`}
          </p>
        </div>
        <div className={styles.timer} role="timer" aria-label="Time left">
          {countdown(task.minutes - task.focused)}
        </div>
        <div className={styles.controls}>
          {status === "finished" ? (
            <>
              <button
                type="button"
                className={styles.primary}
                onClick={() => planner.toggleDone(task.id)}
              >
                <IconCheck size={20} aria-hidden="true" />
                Mark done
              </button>
              <button
                type="button"
                className={styles.quiet}
                onClick={() => planner.extend(task.id)}
              >
                Add 15 min
              </button>
            </>
          ) : (
            <>
              {running ? (
                <button type="button" className={styles.primary} onClick={planner.pause}>
                  <IconPlayerPauseFilled size={20} aria-hidden="true" />
                  Pause
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.primary}
                  disabled={task.done}
                  onClick={() => planner.start(task.id)}
                >
                  <IconPlayerPlayFilled size={20} aria-hidden="true" />
                  {status === "paused" ? "Resume" : "Start focus"}
                </button>
              )}
              <button
                type="button"
                className={styles.quiet}
                disabled={status === undefined}
                onClick={planner.stop}
              >
                <IconPlayerStopFilled size={20} aria-hidden="true" />
                Stop
              </button>
            </>
          )}
        </div>
      </div>
      <Progress.Root
        className={styles.fill}
        value={Math.round(part * 100)}
        aria-label="Focused so far"
      >
        <Progress.Track className={styles.fillTrack}>
          <span
            className={styles.fillWater}
            style={{
              transform: `translateX(${(part - 1) * 100}%)`,
              transitionDuration: running ? `${tickMs}ms` : undefined,
            }}
          >
            <svg
              className={styles.fillEdge}
              viewBox="0 0 18 2720"
              data-running={running ? "" : undefined}
              aria-hidden="true"
            >
              <path d={BANK} transform="matrix(0 1 1 0 0 0)" />
            </svg>
          </span>
          <span className={styles.fillText}>
            <span>{duration(task.focused)} in</span>
            <span>{duration(Math.ceil(task.minutes - task.focused))} to go</span>
          </span>
        </Progress.Track>
      </Progress.Root>
    </section>
  )
}
