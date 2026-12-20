"use client"

import { Collapsible } from "@base-ui/react/collapsible"
import { IconChevronDown } from "@tabler/icons-react"
import {
  Fragment,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from "react"

import { DAY_END, DAY_START, type Task } from "../../tide/data"
import type { Focus } from "../../tide/store"
import { formatClockPadded, speakDuration } from "../../tide/time"
import { Handle, TaskMenu, type MenuAction } from "./controls"
import { Flaps } from "./flaps"
import { boardStatus, clashes, cx, durationCode } from "./format"
import type { Carry } from "./use-carry"

import styles from "./departures.module.css"

const END = "end-of-service"

interface BoardProps {
  /** Scheduled tasks still to depart, earliest first, without the boarding task. */
  readonly rows: readonly Task[]
  /** Tasks that have left the board: completed, or past their slot unfinished. */
  readonly departed: readonly Gone[]
  readonly tasks: readonly Task[]
  readonly focus: Focus | null
  readonly nowMinutes: number | null
  readonly carry: Carry | null
  readonly handleProps: (task: Task) => ComponentProps<"button">
  readonly actionsFor: (task: Task) => readonly MenuAction[]
  /** Rows lifting off the top as they depart or their slot ends. */
  readonly lifting: readonly string[]
  readonly reduced: boolean
  readonly listRef: RefObject<HTMLOListElement | null>
}

/** Where a carried task would land: a rule across the board with its time turning over. */
function Marker({
  carry,
  tasks,
  nowMinutes,
}: {
  readonly carry: Carry
  readonly tasks: readonly Task[]
  readonly nowMinutes: number | null
}) {
  const task = tasks.find((item) => item.id === carry.id)
  if (task === undefined || carry.target.kind !== "board") return null
  const { time } = carry.target
  const clash = clashes(tasks, task.id, time, task.minutes)[0]
  const passed = nowMinutes !== null && time + task.minutes <= nowMinutes
  return (
    <div className={styles.marker} data-carry-marker="">
      <span className={styles.markerTag}>
        <Flaps text={formatClockPadded(time)} className={styles.mono} />
        {clash === undefined ? null : (
          <span className={styles.markerClash}>Clashes with {clash.title}</span>
        )}
        {passed ? <span className={styles.markerClash}>Time has passed: missed</span> : null}
      </span>
    </div>
  )
}

/** A task that has left the board, and whether it went unfinished. */
export interface Gone {
  readonly task: Task
  readonly missed: boolean
}

/** A thin rule between the services behind us and those still to come, at the present time. */
function NowLine({ minutes }: { readonly minutes: number }) {
  const time = formatClockPadded(Math.floor(minutes))
  return (
    <li className={styles.nowLine} data-now-line="">
      <span className={cx(styles.nowTag, styles.mono)}>Now {time}</span>
    </li>
  )
}

/** One service on the board, in fixed columns: time, task, length, status. */
function Row({
  task,
  status,
  carried,
  busy,
  lifting,
  marker,
  handleProps,
  actions,
  rowRef,
}: {
  readonly task: Task
  readonly status: ReturnType<typeof boardStatus>
  readonly carried: boolean
  readonly busy: boolean
  readonly lifting: boolean
  readonly marker: ReactNode
  readonly handleProps: ComponentProps<"button">
  readonly actions: readonly MenuAction[]
  readonly rowRef: (element: HTMLLIElement | null) => void
}) {
  const start = task.start ?? 0
  return (
    <li
      ref={rowRef}
      className={styles.row}
      data-row=""
      data-id={task.id}
      data-start={start}
      data-carried={carried ? "" : undefined}
      data-lifting={lifting ? "" : undefined}
    >
      {marker}
      <Handle
        title={task.title}
        where={`departs ${formatClockPadded(start)}`}
        carried={carried}
        busy={busy}
        {...handleProps}
      />
      <span className={styles.time}>
        <Flaps
          text={formatClockPadded(start)}
          tiles
          label={`Departs ${formatClockPadded(start)}`}
        />
      </span>
      <span className={styles.name}>
        <Flaps text={task.title} />
      </span>
      <span className={styles.meta}>
        <span className={styles.dur}>
          <Flaps text={durationCode(task.minutes)} label={`, ${speakDuration(task.minutes)}`} />
        </span>
        <span className={styles.status} data-tone={status?.tone}>
          <Flaps text={status?.word ?? "       "} tiles label={status ? `, ${status.word}` : ""} />
        </span>
      </span>
      <TaskMenu title={task.title} actions={actions} />
    </li>
  )
}

/**
 * Today's departures board: dense full-width rows that move up in one firm step when a service
 * departs or its slot ends, a thin line at the present time, and the services that have gone
 * (departed, or missed) folded away beneath.
 */
export function Board({
  rows,
  departed,
  tasks,
  focus,
  nowMinutes,
  carry,
  handleProps,
  actionsFor,
  lifting,
  reduced,
  listRef,
}: BoardProps) {
  const rowElements = useRef(new Map<string, HTMLLIElement>())
  const lastTops = useRef(new Map<string, number>())

  // FLIP: when rows change places, each starts where it was and steps to its new place.
  useLayoutEffect(() => {
    const tops = new Map<string, number>()
    for (const [id, element] of rowElements.current) {
      const top = element.offsetTop
      tops.set(id, top)
      const before = lastTops.current.get(id)
      if (!reduced && before !== undefined && before !== top) {
        element.animate(
          [{ transform: `translateY(${before - top}px)` }, { transform: "translateY(0)" }],
          { duration: 170, easing: "cubic-bezier(0.25, 0, 0, 1)" },
        )
      }
    }
    lastTops.current = tops
  })

  const rowRef = (id: string) => (element: HTMLLIElement | null) => {
    if (element === null) rowElements.current.delete(id)
    else rowElements.current.set(id, element)
  }

  const target = carry?.target.kind === "board" ? carry.target : null
  const host =
    target === null
      ? null
      : (rows.find((row) => row.id !== carry?.id && (row.start ?? 0) > target.time)?.id ?? END)
  const marker =
    carry === null ? null : <Marker carry={carry} tasks={tasks} nowMinutes={nowMinutes} />
  // The now line sits above the first row that has not started yet, or at the foot of the rows.
  const showNow = nowMinutes !== null && nowMinutes >= DAY_START && nowMinutes < DAY_END
  const upcoming = nowMinutes === null ? -1 : rows.findIndex((row) => (row.start ?? 0) > nowMinutes)
  const nowAt = upcoming === -1 ? rows.length : upcoming

  return (
    <section className={styles.board} aria-labelledby="departures-heading">
      <h2 id="departures-heading" className={styles.sr} tabIndex={-1}>
        Today&apos;s departures
      </h2>
      <div className={styles.columns} aria-hidden="true">
        <span className={styles.colTime}>Departs</span>
        <span className={styles.colName}>Task</span>
        <span className={styles.colDur}>Length</span>
        <span className={styles.colStatus}>Status</span>
      </div>
      <ol ref={listRef} className={styles.list} aria-label="Departures, earliest first">
        {rows.map((task, index) => (
          <Fragment key={task.id}>
            {showNow && index === nowAt ? <NowLine minutes={nowMinutes} /> : null}
            <Row
              task={task}
              status={boardStatus(task, focus, nowMinutes)}
              carried={carry?.id === task.id}
              busy={carry !== null}
              lifting={lifting.includes(task.id)}
              marker={host === task.id ? marker : null}
              handleProps={handleProps(task)}
              actions={actionsFor(task)}
              rowRef={rowRef(task.id)}
            />
          </Fragment>
        ))}
        {showNow && nowAt === rows.length ? <NowLine minutes={nowMinutes} /> : null}
        {rows.length === 0 ? (
          <li className={styles.empty}>
            No more departures today. Drag a task from the platform, or add one.
          </li>
        ) : null}
        <li className={styles.endRow}>
          {host === END ? marker : null}
          <span className={styles.time}>
            <Flaps text={formatClockPadded(DAY_END)} tiles label="23:00" />
          </span>
          <span className={styles.endLabel}>End of service</span>
        </li>
      </ol>
      <Departed tasks={departed} actionsFor={actionsFor} />
    </section>
  )
}

/** Services already gone, folded beneath the board so they can be reinstated. */
function Departed({
  tasks: gone,
  actionsFor,
}: {
  readonly tasks: readonly Gone[]
  readonly actionsFor: (task: Task) => readonly MenuAction[]
}) {
  return (
    <Collapsible.Root className={styles.departed}>
      <h2 className={styles.departedHeading}>
        <Collapsible.Trigger className={styles.departedTrigger}>
          <IconChevronDown aria-hidden="true" size={20} stroke={2} className={styles.chevron} />
          Departed
          <span className={styles.count}>{gone.length}</span>
        </Collapsible.Trigger>
      </h2>
      <Collapsible.Panel className={styles.departedPanel}>
        {gone.length === 0 ? (
          <p className={styles.emptyNote}>Nothing has departed yet.</p>
        ) : (
          <ul className={styles.list}>
            {gone.map(({ task, missed }) => (
              <li key={task.id} className={cx(styles.row, styles.goneRow)}>
                <span className={styles.time}>
                  <Flaps
                    text={task.start === null ? "--:--" : formatClockPadded(task.start)}
                    tiles
                    label={task.start === null ? "Unscheduled" : formatClockPadded(task.start)}
                  />
                </span>
                <span className={styles.name}>
                  <Flaps text={task.title} />
                </span>
                <span className={styles.meta}>
                  <span className={styles.dur}>
                    <Flaps
                      text={durationCode(task.minutes)}
                      label={`, ${speakDuration(task.minutes)}`}
                    />
                  </span>
                  <span className={styles.status} data-tone={missed ? "late" : "quiet"}>
                    <Flaps
                      text={missed ? "Missed" : "Departed"}
                      tiles
                      label={missed ? ", missed" : ", departed"}
                    />
                  </span>
                </span>
                <TaskMenu title={task.title} actions={actionsFor(task)} />
              </li>
            ))}
          </ul>
        )}
      </Collapsible.Panel>
    </Collapsible.Root>
  )
}
