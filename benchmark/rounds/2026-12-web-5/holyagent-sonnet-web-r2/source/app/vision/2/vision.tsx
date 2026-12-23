"use client"

import "@fontsource-variable/literata/opsz.css"
import "@fontsource-variable/source-sans-3"
import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Menu } from "@base-ui/react/menu"
import {
  IconArrowsHorizontal,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconStack2,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react"

import {
  BEST_DAY,
  CATEGORIES,
  DAY_LENGTH,
  DAY_START,
  DAYS,
  HOURS,
  type Task,
  TODAY,
  WEEK_LABEL,
  WEEK_TOTALS,
} from "../../tide/data"
import { CategoryIcon } from "../../tide/icons"
import { Announcer, FastSwitch, Hidden, Now, Placer, WithToasts } from "../../tide/parts"
import type { ScheduledTask } from "../../tide/planner"
import { type Editing, TaskDialog } from "../../tide/task-dialog"
import { clock, countdown, length, span } from "../../tide/time"
import {
  isSeen,
  isStill,
  minuteAt,
  type Placing,
  SHELF,
  useLanding,
  usePlacement,
} from "../../tide/use-placement"
import { mainControl, type Planner, progress, remaining, usePlanner } from "../../tide/use-planner"

import styles from "./vision.module.css"

const vars = (values: Readonly<Record<`--${string}`, string | number>>) => values as CSSProperties
const left = (minutes: number) => `${((minutes - DAY_START) / DAY_LENGTH) * 100}%`
const wide = (minutes: number) => `${(minutes / DAY_LENGTH) * 100}%`

/** Vision 2, Tide Coming In: the day as a river. */
export function Vision() {
  return (
    <WithToasts look={styles}>
      <River />
    </WithToasts>
  )
}

function River() {
  const planner = usePlanner()
  const [editing, setEditing] = useState<Editing>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const { totals } = planner

  const placing = usePlacement({
    planner,
    rule: "nearest",
    scroller: () => scroller.current,
    locate: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const river = scroller.current?.firstElementChild?.getBoundingClientRect()
      if (box === undefined || river === undefined) return null
      if (x < box.left || x > box.right || y < box.top - 8 || y > box.bottom + 8) return null
      return minuteAt((x - river.left) / river.width)
    },
  })

  return (
    <div className={styles.app} data-running={planner.running || undefined}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <h1>
            {TODAY.weekday}, {TODAY.day} {TODAY.month}
          </h1>
          <div className={styles.headTools}>
            <button
              type="button"
              className={styles.quiet}
              onClick={() => setEditing({ task: null })}
            >
              <IconPlus size={20} aria-hidden="true" /> Add task
            </button>
            <WeekSheet />
          </div>
        </div>
        <div className={styles.dayLine} aria-hidden="true">
          <span
            style={vars({
              "--done": totals.planned === 0 ? 0 : Math.min(1, totals.focused / totals.planned),
            })}
          />
        </div>
        <p className={styles.dayText}>
          {length(totals.focused)} focused of {length(totals.planned)} planned, {totals.done} of{" "}
          {totals.count} tasks done
        </p>
      </header>

      <main className={styles.main}>
        <Band planner={planner} placing={placing} scroller={scroller} />
        <Actions planner={planner} placing={placing} onEdit={(task) => setEditing({ task })} />
        <div className={styles.bank}>
          <Shelf planner={planner} placing={placing} onEdit={(task) => setEditing({ task })} />
          <FocusCard planner={planner} />
        </div>
      </main>

      {placing.carried !== null && (
        <div ref={placing.ghostRef} className={styles.ghost} aria-hidden="true">
          <span className={styles.chip} data-category={placing.carried.category}>
            <CategoryIcon category={placing.carried.category} />
            {placing.carried.title}
          </span>
        </div>
      )}
      <TaskDialog
        planner={planner}
        editing={editing}
        look={styles}
        mark={(category) => <CategoryIcon category={category} />}
        onClose={() => setEditing(null)}
      />
      <Announcer planner={planner} />
    </div>
  )
}

/** Brings a minute of the day to the left third of the band. */
const drift = (area: HTMLElement | null, minutes: number, behavior: ScrollBehavior) => {
  const river = area?.firstElementChild
  if (area === null || !(river instanceof HTMLElement)) return
  const x = ((minutes - DAY_START) / DAY_LENGTH) * river.offsetWidth
  area.scrollTo({ left: x - area.clientWidth * 0.3, behavior: isStill() ? "instant" : behavior })
}

const push = (area: HTMLElement | null, direction: 1 | -1) =>
  area?.scrollBy({
    left: direction * area.clientWidth * 0.6,
    behavior: isStill() ? "instant" : "smooth",
  })

function Band({
  planner,
  placing,
  scroller,
}: {
  readonly planner: Planner
  readonly placing: Placing
  readonly scroller: RefObject<HTMLDivElement | null>
}) {
  const { preview } = placing
  const { minute } = planner
  const opened = useRef(minute)

  useEffect(() => {
    drift(scroller.current, opened.current, "instant")
  }, [scroller])

  const followed = preview?.via === "keys" ? preview.start : null
  useEffect(() => {
    if (followed === null) return
    drift(scroller.current, followed, "smooth")
    scroller.current?.parentElement?.scrollIntoView({ block: "nearest" })
  }, [followed, scroller])

  // A block that gets a time out of sight is followed there.
  const { selected } = planner
  const from = selected?.start ?? null
  const to = from === null || selected === undefined ? null : from + selected.duration
  useEffect(() => {
    const area = scroller.current
    const width = area?.firstElementChild?.clientWidth ?? 0
    if (area === null || from === null || to === null) return
    const x = (minutes: number) => ((minutes - DAY_START) / DAY_LENGTH) * width
    if (!isSeen(x(from), x(to), area.scrollLeft, area.clientWidth)) drift(area, from, "smooth")
  }, [from, to, scroller])

  return (
    <section className={styles.band} aria-labelledby="band-title">
      <div className={styles.bandHead}>
        <h2 id="band-title">The day</h2>
        <div className={styles.bandTools}>
          <button type="button" onClick={() => push(scroller.current, -1)}>
            <IconChevronLeft size={20} aria-hidden="true" />{" "}
            <span className={styles.word}>Earlier</span>
          </button>
          <button type="button" onClick={() => drift(scroller.current, minute, "smooth")}>
            Now, {clock(minute)}
          </button>
          <button type="button" onClick={() => push(scroller.current, 1)}>
            <span className={styles.word}>Later</span>{" "}
            <IconChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div ref={scroller} className={styles.scroller}>
        <div className={styles.river} onPointerDown={placing.pick}>
          <div className={styles.waves} aria-hidden="true">
            <span className={styles.waveBack} />
            <span className={styles.waveFront} />
          </div>
          <div className={styles.depths} aria-hidden="true">
            {planner.agenda.map((task) => (
              <span
                key={task.id}
                style={{
                  left: left(task.start),
                  width: wide(task.duration),
                  ...vars({ "--done": progress(task) }),
                }}
              />
            ))}
          </div>
          {HOURS.map((hour) => (
            <div key={hour} className={styles.hour} style={{ left: left(hour) }}>
              {clock(hour)}
            </div>
          ))}
          <ol className={styles.blocks}>
            {planner.agenda.map((task) => (
              <Block key={task.id} task={task} planner={planner} placing={placing} />
            ))}
          </ol>
          {preview !== null && (
            <div
              className={styles.preview}
              style={{ left: left(preview.start), width: wide(preview.task.duration) }}
              data-blocked={preview.blocker !== null || undefined}
              aria-hidden="true"
            >
              {preview.blocker === null
                ? clock(preview.start)
                : `“${preview.blocker}” is in the way`}
            </div>
          )}
          <div className={styles.now} style={{ left: left(planner.now / 60) }}>
            <Hidden>Now</Hidden>
            <Now planner={planner} />
          </div>
        </div>
      </div>
      <Placer placing={placing} look={styles} />
    </section>
  )
}

const SETTLE = { duration: 620, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" }

function Block({
  task,
  planner,
  placing,
}: {
  readonly task: ScheduledTask
  readonly planner: Planner
  readonly placing: Placing
}) {
  const element = useRef<HTMLLIElement>(null)
  useLanding(element, task.id, task.start, placing.landing, SETTLE)
  const live = planner.timer?.taskId === task.id && planner.running
  return (
    <li
      ref={element}
      className={styles.block}
      style={{ left: left(task.start), width: wide(task.duration) }}
      data-category={task.category}
      data-short={task.duration < 30 || undefined}
      data-done={task.done || undefined}
      data-live={live || undefined}
      data-carried={placing.placement?.task.id === task.id || undefined}
    >
      <button
        type="button"
        data-task={task.id}
        aria-pressed={planner.selected?.id === task.id}
        onPointerDown={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          placing.grab(event, task, ((event.clientX - box.left) / box.width) * task.duration)
        }}
        onClick={() => planner.select(task.id)}
      >
        <span className={styles.fill} style={vars({ "--done": progress(task) })} />
        <span className={styles.blockIcon}>
          {task.done ? (
            <IconCheck size={18} stroke={2.5} aria-label="Done:" />
          ) : (
            <CategoryIcon category={task.category} />
          )}
          <span className={styles.blockTime}>{clock(task.start)}</span>
        </span>
        <span className={styles.blockName}>{task.title}</span>
        <Hidden>
          {length(task.duration)}, {CATEGORIES[task.category]}
        </Hidden>
      </button>
    </li>
  )
}

function Actions({
  planner,
  placing,
  onEdit,
}: {
  readonly planner: Planner
  readonly placing: Placing
  readonly onEdit: (task: Task) => void
}) {
  const { selected } = planner
  const task = selected !== undefined && selected.start !== null ? selected : undefined
  return (
    <div className={styles.actionRow}>
      {task === undefined ? (
        <p>Choose a block on the river to move it, change it or start its timer.</p>
      ) : (
        <section aria-label={`Actions for ${task.title}`}>
          <h3>{task.title}</h3>
          <button type="button" onClick={() => planner.toggleDone(task)}>
            <IconCheck size={18} aria-hidden="true" /> {task.done ? "Reopen" : "Done"}
          </button>
          <button
            type="button"
            onClick={() => (planner.running ? planner.pause() : planner.focus(task))}
            hidden={planner.running && planner.focusTask?.id !== task.id}
          >
            {planner.running ? (
              <>
                <IconPlayerPause size={18} aria-hidden="true" /> Pause focus
              </>
            ) : (
              <>
                <IconPlayerPlay size={18} aria-hidden="true" /> Start focus
              </>
            )}
          </button>
          <button type="button" onClick={() => placing.begin(task)}>
            <IconArrowsHorizontal size={18} aria-hidden="true" /> Move
          </button>
          <button type="button" onClick={() => planner.unschedule(task)}>
            <IconStack2 size={18} aria-hidden="true" /> Back to the shelf
          </button>
          <button type="button" onClick={() => onEdit(task)}>
            <IconPencil size={18} aria-hidden="true" /> Edit
          </button>
          <button type="button" onClick={() => planner.remove(task)}>
            <IconTrash size={18} aria-hidden="true" /> Remove
          </button>
        </section>
      )}
    </div>
  )
}

function Shelf({
  planner,
  placing,
  onEdit,
}: {
  readonly planner: Planner
  readonly placing: Placing
  readonly onEdit: (task: Task) => void
}) {
  const [menu, setMenu] = useState<{ readonly id: string; readonly anchor: Element } | null>(null)
  // The menu keeps its content and its place while it fades out.
  const [last, setLast] = useState(menu)
  if (menu !== null && menu !== last) setLast(menu)
  const task = planner.tasks.find(({ id }) => id === last?.id)
  const waiting = planner.waiting.filter((entry) => !entry.done).length

  return (
    <section
      className={styles.shelf}
      aria-labelledby="shelf-title"
      data-target={placing.placement?.overShelf || undefined}
      {...SHELF}
    >
      <h2 id="shelf-title">
        On the bank <span>{waiting} waiting</span>
      </h2>
      {planner.waiting.length === 0 ? (
        <p className={styles.empty}>The bank is empty: every task is on the water.</p>
      ) : (
        <ul>
          {planner.waiting.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className={styles.chip}
                data-task={entry.id}
                data-category={entry.category}
                data-done={entry.done || undefined}
                data-carried={placing.placement?.task.id === entry.id || undefined}
                aria-haspopup="menu"
                aria-expanded={menu?.id === entry.id}
                onPointerDown={(event) => placing.grab(event, entry)}
                onClick={(event) => {
                  planner.select(entry.id)
                  setMenu({ id: entry.id, anchor: event.currentTarget })
                }}
              >
                {entry.done ? (
                  <IconCheck size={18} stroke={2.5} aria-label="Done:" />
                ) : (
                  <CategoryIcon category={entry.category} />
                )}
                {entry.title}
                <span>{length(entry.duration)}</span>
                <Hidden>, {CATEGORIES[entry.category]}</Hidden>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Menu.Root open={menu !== null} onOpenChange={(open) => !open && setMenu(null)}>
        <Menu.Portal>
          <Menu.Positioner
            anchor={last?.anchor ?? null}
            side="top"
            align="start"
            sideOffset={8}
            className={styles.menuPlace}
          >
            {task !== undefined && (
              <Menu.Popup className={styles.menu} aria-label={task.title}>
                <Menu.Item onClick={() => requestAnimationFrame(() => placing.begin(task))}>
                  <IconRipple size={18} aria-hidden="true" /> Place on the river
                </Menu.Item>
                <Menu.Item onClick={() => planner.focus(task)}>
                  <IconPlayerPlay size={18} aria-hidden="true" /> Start focus now
                </Menu.Item>
                <Menu.Item onClick={() => planner.toggleDone(task)}>
                  <IconCheck size={18} aria-hidden="true" /> {task.done ? "Reopen" : "Done"}
                </Menu.Item>
                <Menu.Item onClick={() => onEdit(task)}>
                  <IconPencil size={18} aria-hidden="true" /> Edit
                </Menu.Item>
                <Menu.Item onClick={() => planner.remove(task)}>
                  <IconTrash size={18} aria-hidden="true" /> Remove
                </Menu.Item>
              </Menu.Popup>
            )}
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </section>
  )
}

function FocusCard({ planner }: { readonly planner: Planner }) {
  const { focusTask, timer } = planner
  const main = mainControl(planner)
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <div className={styles.focusText}>
        <h2 id="focus-title">{focusTask?.title ?? "Nothing chosen yet"}</h2>
        <p>
          {focusTask === undefined
            ? "Choose a task to focus on"
            : focusTask.start === null
              ? `${length(focusTask.duration)}, not on the river yet`
              : `${span(focusTask.start, focusTask.duration)}, ${length(Math.floor(focusTask.focused / 60))} focused`}
        </p>
      </div>
      <div className={styles.timer} role="timer" aria-label="Time remaining">
        {countdown(remaining(focusTask))}
      </div>
      <div className={styles.basin} aria-hidden="true">
        <div className={styles.water} style={vars({ "--done": progress(focusTask) })}>
          <span className={styles.shore} />
        </div>
      </div>
      <div className={styles.controls}>
        <Button
          className={styles.main}
          focusableWhenDisabled
          disabled={main.disabled}
          onClick={main.run}
        >
          {main.kind === "pause" ? (
            <IconPlayerPause size={20} aria-hidden="true" />
          ) : main.kind === "done" ? (
            <IconCheck size={20} aria-hidden="true" />
          ) : (
            <IconPlayerPlay size={20} aria-hidden="true" />
          )}
          {main.label}
        </Button>
        {timer?.status === "finished" && focusTask !== undefined ? (
          <Button className={styles.quiet} onClick={() => planner.extend(focusTask)}>
            <IconPlus size={20} aria-hidden="true" /> Add 15 min
          </Button>
        ) : (
          <Button
            className={styles.quiet}
            focusableWhenDisabled
            disabled={timer === null}
            onClick={planner.stop}
          >
            <IconPlayerStop size={20} aria-hidden="true" /> Stop
          </Button>
        )}
        <FastSwitch planner={planner} look={styles} />
      </div>
    </section>
  )
}

const CHART = { width: 560, height: 210, top: 34, side: 40 } as const
const PEAK = Math.max(...DAYS.map((day) => day.totals.planned))

type Point = readonly [x: number, y: number]

const pointOf = (minutes: number, index: number): Point => [
  CHART.side + (index * (CHART.width - 2 * CHART.side)) / (DAYS.length - 1),
  CHART.height - (minutes / PEAK) * (CHART.height - CHART.top),
]

/** A smooth curve through points, flat at each end and never past a point, like a swell. */
const swell = (points: ReadonlyArray<Point>) =>
  points
    .map(([x, y], index) => {
      const before = points[index - 1]
      if (before === undefined) return `M ${x} ${y}`
      const middle = (before[0] + x) / 2
      return `C ${middle} ${before[1]}, ${middle} ${y}, ${x} ${y}`
    })
    .join(" ")

const FOCUSED = DAYS.map((day, index) => pointOf(day.totals.focused, index))
const PLANNED = DAYS.map((day, index) => pointOf(day.totals.planned, index))
const SHORE = CHART.width - CHART.side

function WeekSheet() {
  return (
    <Dialog.Root>
      <Dialog.Trigger className={styles.quiet}>Last week</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.sheet}>
          <Dialog.Title className={styles.sheetTitle}>The week of {WEEK_LABEL}</Dialog.Title>
          <Dialog.Close className={styles.close} aria-label="Close">
            <IconX size={22} aria-hidden="true" />
          </Dialog.Close>
          <Dialog.Description className={styles.sheetText}>
            You focused for {length(WEEK_TOTALS.focused)} of the {length(WEEK_TOTALS.planned)} you
            planned, and finished {WEEK_TOTALS.done} of {WEEK_TOTALS.count} tasks. The swell was
            highest on {BEST_DAY.weekday}.
          </Dialog.Description>
          <figure className={styles.chart}>
            <svg viewBox={`0 0 ${CHART.width} ${CHART.height + 30}`} aria-hidden="true">
              <g className={styles.swell}>
                <path
                  className={styles.area}
                  d={`${swell(FOCUSED)} L ${SHORE} ${CHART.height} L ${CHART.side} ${CHART.height} Z`}
                />
                <path className={styles.crest} d={swell(FOCUSED)} />
              </g>
              <path className={styles.plannedLine} d={swell(PLANNED)} />
              {DAYS.map((day, index) => {
                const [x, y] = FOCUSED[index] ?? [0, 0]
                return (
                  <g key={day.day}>
                    <circle className={styles.dot} cx={x} cy={y} r={5} />
                    <text x={x} y={CHART.height + 24}>
                      {day.short}
                    </text>
                  </g>
                )
              })}
            </svg>
            <figcaption>
              <span className={styles.keyArea} /> Focused <span className={styles.keyLine} />{" "}
              Planned
            </figcaption>
          </figure>
          <table className={styles.days}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {DAYS.map(({ weekday, day, totals }) => (
                <tr key={day}>
                  <th scope="row">{weekday}</th>
                  <td>{length(totals.focused)}</td>
                  <td>{length(totals.planned)}</td>
                  <td>
                    {totals.done} of {totals.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
