"use client"

import { Dialog } from "@base-ui/react/dialog"
import {
  IconBook2,
  IconBrain,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClipboardList,
  IconCurrentLocation,
  IconLeaf,
  IconMapPin,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconUsers,
  IconX,
} from "@tabler/icons-react"
import Link from "next/link"
import { type RefObject, useEffect, useRef } from "react"

import {
  type CategoryId,
  categoryName,
  pastWeek,
  type ReviewDay,
  type Task,
  weekTotals,
} from "../../tide/content"
import { cx } from "../../tide/cx"
import {
  focusLabel,
  useFocusedToday,
  useLiveTasks,
  useMidnight,
  useReading,
} from "../../tide/focus"
import { hidden, IconButton, Kit, type Look, taskActions } from "../../tide/kit"
import { reducedMotion } from "../../tide/motion"
import { type Range, type Scheduled, trailOf } from "../../tide/plan"
import {
  clock,
  countdown,
  dayMonth,
  duration,
  hoursMinutes,
  minuteOfDay,
  span,
  useSecond,
  weekday,
  weekdayShort,
} from "../../tide/time"
import { type Tide, useTide } from "../../tide/use-tide"
import { useMedia, useView } from "../../tide/view"
import { fonts } from "./fonts"

import styles from "./shore.module.css"

const ICONS = {
  deep: IconBrain,
  people: IconUsers,
  admin: IconClipboardList,
  health: IconLeaf,
  learning: IconBook2,
} as const

function CategoryIcon({
  category,
  size = 18,
}: {
  readonly category: CategoryId
  readonly size?: number
}) {
  const Icon = ICONS[category]
  return <Icon aria-hidden="true" size={size} stroke={1.75} className={styles.icon} />
}

const VIEWS = ["day", "week"] as const

/** Where a minute lies on the river, from its start, as a share of the range. */
const at = (minute: number, { from, to }: Range) => `${((minute - from) / (to - from)) * 100}%`

/** One stretch of waves, repeated along the water. */
function Waves({ className }: { readonly className: string | undefined }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 2400 24" preserveAspectRatio="none">
      <path
        d={`M0 14 ${Array.from({ length: 20 }, () => "q30 -14 60 0 t60 0").join(" ")} V24 H0 Z`}
      />
    </svg>
  )
}

function BlockWater({ task, tide }: { readonly task: Task; readonly tide: Tide }) {
  const { share } = useReading(task, tide.focus)
  return (
    <span
      aria-hidden="true"
      className={styles.blockWater}
      style={{ transform: `translateX(${(share - 1) * 100}%)` }}
    />
  )
}

function Block({
  task,
  tide,
  index,
  room,
}: {
  readonly task: Scheduled
  readonly tide: Tide
  readonly index: number
  /** The free minutes from this task's start to the next one, for a label wider than its block. */
  readonly room: number
}) {
  const { range } = tide
  const small = task.minutes <= 15
  const focused = tide.focus?.taskId === task.id
  return (
    <li
      className={styles.block}
      style={{
        left: at(task.start, range),
        width: `${(task.minutes / (range.to - range.from)) * 100}%`,
        "--lift": index % 2,
        "--room": room / 60,
      }}
      data-item={task.id}
      data-category={task.category}
      data-small={small || undefined}
      data-done={task.done || undefined}
      data-selected={tide.selectedId === task.id || undefined}
      data-carried={tide.drag?.id === task.id || tide.placing?.id === task.id || undefined}
      onPointerDown={(event) => tide.grab(task.id, event)}
    >
      <button
        type="button"
        className={styles.hull}
        data-task={task.id}
        aria-pressed={tide.selectedId === task.id}
        title={task.title}
        onClick={() => tide.select(tide.selectedId === task.id ? null : task.id)}
        onContextMenu={(event) => tide.openMenu(task.id, event.currentTarget, event)}
      >
        <BlockWater task={task} tide={tide} />
        <span className={styles.when}>
          {task.done ? (
            <IconCheck aria-hidden="true" size={18} stroke={2} className={styles.icon} />
          ) : (
            <CategoryIcon category={task.category} />
          )}
          <span className={small ? hidden : undefined}>{clock(task.start)}</span>
        </span>{" "}
        <span className={styles.name}>{task.title}</span>
        <span className={hidden}>
          , {categoryName(task.category)}, {duration(task.minutes)}
          {task.done ? ", done" : ""}
          {focused ? ", in focus" : ""}
        </span>
      </button>
    </li>
  )
}

/** The present on the river, and deeper water wherever time was really focused. */
function Present({ tide }: { readonly tide: Tide }) {
  const now = useSecond()
  const minute = minuteOfDay(now)
  return (
    <>
      {trailOf(tide.plan, now, useMidnight()).map(({ taskId, from, to }) => (
        <span
          key={`${taskId}-${from}`}
          aria-hidden="true"
          className={styles.depth}
          style={{ left: at(from, tide.range), width: at(tide.range.from + to - from, tide.range) }}
        />
      ))}
      <div className={styles.now} data-now="" style={{ left: at(minute, tide.range) }}>
        <span className={styles.nowLabel}>
          <IconMapPin aria-hidden="true" size={14} stroke={2} />
          <span className={hidden}>Now </span>
          {clock(minute)}
        </span>
      </div>
    </>
  )
}

const drift = (scroller: HTMLElement | null, to: "now" | -1 | 1, smooth = true) => {
  const now = scroller?.querySelector<HTMLElement>("[data-now]")
  if (scroller === null || now === null || now === undefined) return
  const width = scroller.clientWidth
  scroller.scrollTo({
    left: to === "now" ? now.offsetLeft - width * 0.3 : scroller.scrollLeft + to * width * 0.6,
    behavior: smooth && !reducedMotion() ? "smooth" : "instant",
  })
}

const SHORT_LABELS: Readonly<Record<string, string>> = {
  done: "Done",
  place: "Move",
  shelve: "Shelf",
  edit: "Edit",
  remove: "Remove",
}

/** The row of actions of the selected block, in room the band always keeps for it. */
function Actions({ tide }: { readonly tide: Tide }) {
  const task = tide.selected
  if (task === null || task.start === null)
    return <p className={styles.hint}>Choose a task on the water to act on it.</p>
  return (
    <div className={styles.actions} role="toolbar" aria-label={`Actions for ${task.title}`}>
      {taskActions(tide, task).map(({ id, label, icon, run }) => (
        <button
          key={id}
          type="button"
          aria-label={label}
          data-main={id === "focus" || undefined}
          onClick={run}
        >
          {icon}
          <span>
            {id === "focus"
              ? label.replace(" focus", "")
              : task.done && id === "done"
                ? "Not done"
                : SHORT_LABELS[id]}
          </span>
        </button>
      ))}
    </div>
  )
}

function River({
  tide,
  band,
  scroller,
  surface,
}: {
  readonly tide: Tide
  readonly band: RefObject<HTMLElement | null>
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly surface: RefObject<HTMLDivElement | null>
}) {
  const { range, drag, placing, agenda } = tide
  useEffect(() => drift(scroller.current, "now", false), [scroller])
  const target =
    drag?.zone === "day" && drag.start !== null ? { id: drag.id, start: drag.start } : placing
  const landing = tide.taskOf(target?.id)
  const hours = Array.from(
    { length: (range.to - range.from) / 60 + 1 },
    (_, index) => range.from + index * 60,
  )
  return (
    <section ref={band} className={styles.band} aria-label="Today on the water">
      <div className={styles.water} aria-hidden="true">
        <Waves className={styles.wavesFar} />
        <Waves className={styles.wavesNear} />
      </div>
      <div ref={scroller} className={styles.scroller}>
        <div
          ref={surface}
          className={styles.surface}
          data-surface=""
          style={{ "--hours": (range.to - range.from) / 60 }}
          onPointerDown={(event) => {
            if (placing === null) return
            const box = event.currentTarget.getBoundingClientRect()
            tide.placeAt(
              range.from + ((event.clientX - box.left) / box.width) * (range.to - range.from),
            )
          }}
        >
          <div aria-hidden="true">
            {hours.map((hour) => (
              <span key={hour} className={styles.hour} style={{ left: at(hour, range) }}>
                {clock(hour)}
              </span>
            ))}
          </div>
          <Present tide={tide} />
          <ol className={styles.blocks} aria-label="Scheduled tasks">
            {agenda.map((task, index) => (
              <Block
                key={task.id}
                task={task}
                tide={tide}
                index={index}
                room={(agenda[index + 1]?.start ?? range.to) - task.start}
              />
            ))}
          </ol>
          {target === null || landing === null ? null : (
            <div
              aria-hidden="true"
              className={styles.slot}
              data-preview=""
              style={{
                left: at(target.start, range),
                width: `${(landing.minutes / (range.to - range.from)) * 100}%`,
              }}
            >
              <span>{clock(target.start)}</span>
            </div>
          )}
        </div>
      </div>
      <div className={styles.quay}>
        <Actions tide={tide} />
        <div className={styles.drift}>
          <button type="button" onClick={() => drift(scroller.current, -1)}>
            <IconChevronLeft aria-hidden="true" size={18} />
            Earlier
          </button>
          <button type="button" onClick={() => drift(scroller.current, "now")}>
            <IconCurrentLocation aria-hidden="true" size={18} />
            Now
          </button>
          <button type="button" onClick={() => drift(scroller.current, 1)}>
            Later
            <IconChevronRight aria-hidden="true" size={18} />
          </button>
        </div>
      </div>
    </section>
  )
}

function Shelf({ tide }: { readonly tide: Tide }) {
  return (
    <section
      className={styles.shelf}
      aria-labelledby="shelf"
      data-drop="shelf"
      data-over={tide.drag?.zone === "shelf" || undefined}
    >
      <h2 id="shelf">On the shelf</h2>
      {tide.waiting.length === 0 ? (
        <p className={styles.hint}>
          The shelf is empty. Add a task, or drag one here to take it off the water.
        </p>
      ) : (
        <ul className={styles.chips}>
          {tide.waiting.map((task) => (
            <li
              key={task.id}
              className={styles.chip}
              data-item={task.id}
              data-category={task.category}
              data-done={task.done || undefined}
              data-carried={tide.drag?.id === task.id || undefined}
              onPointerDown={(event) => tide.grab(task.id, event)}
            >
              <button
                type="button"
                className={styles.chipMain}
                data-task={task.id}
                aria-haspopup="menu"
                onClick={(event) => tide.openMenu(task.id, event.currentTarget)}
                onContextMenu={(event) => tide.openMenu(task.id, event.currentTarget, event)}
              >
                {task.done ? (
                  <IconCheck aria-hidden="true" size={18} className={styles.icon} />
                ) : (
                  <CategoryIcon category={task.category} />
                )}
                <span className={styles.name}>{task.title}</span>{" "}
                <span className={styles.length}>{duration(task.minutes)}</span>
                <span className={hidden}>
                  , {categoryName(task.category)}
                  {task.done ? ", done" : ""}
                </span>
              </button>
              <IconButton
                tokens={LOOK.tokens}
                className={styles.launch}
                label={`Place ${task.title} on the water`}
                hint="Place on the water"
                data-no-drag=""
                onClick={() => tide.beginPlacing(task.id)}
              >
                <IconRipple aria-hidden="true" size={20} stroke={1.75} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Gauge({ task, tide }: { readonly task: Task; readonly tide: Tide }) {
  const { remaining, elapsed, share } = useReading(task, tide.focus)
  return (
    <>
      <p className={styles.numerals} role="timer" aria-label="Time left">
        {countdown(remaining)}
      </p>
      <div className={styles.tank} data-running={tide.running || undefined}>
        <div
          className={styles.tide}
          style={{ transform: `translateX(${(share - 1) * 100}%)` }}
          data-empty={share === 0 || undefined}
        >
          <svg aria-hidden="true" viewBox="0 0 16 192" className={styles.lip}>
            <path d="M0 0 H6 q10 12 0 24 t0 24 t0 24 t0 24 t0 24 t0 24 t0 24 t0 24 H0 Z" />
          </svg>
        </div>
      </div>
      <p className={styles.gauge}>
        <span>{duration(Math.floor(elapsed / 60_000))} focused</span>
        <span>{duration(task.minutes)} planned</span>
      </p>
    </>
  )
}

function FocusCard({ tide }: { readonly tide: Tide }) {
  const { current: task, focus, running } = tide
  return (
    <section className={styles.focus} aria-labelledby="focus">
      {task === null ? (
        <>
          <h2 id="focus">All done</h2>
          <p className={styles.hint}>Every task is finished. Add one to focus on it.</p>
        </>
      ) : (
        <>
          <div className={styles.focusHead}>
            <h2 id="focus">{task.title}</h2>
            <p>
              <CategoryIcon category={task.category} />
              {task.start === null
                ? "Waiting on the shelf"
                : `Planned ${span(task.start, task.minutes)}`}
            </p>
          </div>
          <Gauge task={task} tide={tide} />
          <div className={styles.controls}>
            <button
              type="button"
              className={styles.primary}
              data-start=""
              onClick={() => tide.toggleFocus(task.id)}
            >
              {running ? (
                <IconPlayerPause aria-hidden="true" size={20} />
              ) : (
                <IconPlayerPlay aria-hidden="true" size={20} />
              )}
              {focusLabel(tide, task)}
            </button>
            {focus === null ? null : (
              <button type="button" className={styles.secondary} onClick={tide.stopFocus}>
                <IconPlayerStop aria-hidden="true" size={20} />
                Stop
              </button>
            )}
            <button
              type="button"
              className={styles.secondary}
              onClick={() => tide.setDone(task.id, true)}
            >
              <IconCheck aria-hidden="true" size={20} />
              Done
            </button>
          </div>
        </>
      )}
    </section>
  )
}

const CHART = { width: 560, height: 220, top: 44, side: 28 }

/** A smooth line through the points that never swings past them. */
const smooth = (points: ReadonlyArray<readonly [number, number]>) => {
  const slopes = points.slice(1).map(([x, y], index) => {
    const [px, py] = points[index] ?? [0, 0]
    return (y - py) / (x - px)
  })
  const tangents = points.map((_, index) => {
    const before = slopes[index - 1] ?? 0
    const after = slopes[index] ?? 0
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after)
  })
  return points
    .map(([x, y], index) => {
      if (index === 0) return `M${x} ${y}`
      const [px, py] = points[index - 1] ?? [0, 0]
      const third = (x - px) / 3
      return `C${px + third} ${py + third * (tangents[index - 1] ?? 0)} ${x - third} ${y - third * (tangents[index] ?? 0)} ${x} ${y}`
    })
    .join(" ")
}

function Swell({ days }: { readonly days: ReadonlyArray<ReviewDay> }) {
  const { width, height, top, side } = CHART
  const most = Math.max(...days.flatMap((day) => [day.planned, day.focused]), 60)
  const x = (index: number) => side + (index * (width - side * 2)) / 6
  const y = (minutes: number) => height - 8 - (minutes / most) * (height - 8 - top)
  const focused = smooth(days.map((day, index) => [x(index), y(day.focused)] as const))
  const planned = smooth(days.map((day, index) => [x(index), y(day.planned)] as const))
  return (
    <figure className={styles.chart}>
      <svg viewBox={`0 0 ${width} ${height + 30}`} aria-hidden="true">
        <g className={styles.rise}>
          <path
            className={styles.swell}
            d={`${focused} L${width} ${y(days[6]?.focused ?? 0)} V${height} H0 V${y(days[0]?.focused ?? 0)} L${x(0)} ${y(days[0]?.focused ?? 0)} Z`}
          />
          <path className={styles.crest} d={focused} />
        </g>
        <path className={styles.plan} d={planned} />
        {days.map((day, index) => (
          <g key={day.date.getTime()}>
            <circle cx={x(index)} cy={y(day.focused)} r="5" className={styles.buoy} />
            <text x={x(index)} y={y(day.focused) - 14} className={styles.value}>
              {hoursMinutes(day.focused)}
            </text>
            <text x={x(index)} y={height + 22} className={styles.dayLabel}>
              {day.isToday ? "Today" : weekdayShort(day.date)}
            </text>
          </g>
        ))}
      </svg>
      <figcaption>
        <span className={styles.keySwell}>Focused, in hours</span>
        <span className={styles.keyPlan}>Planned</span>
      </figcaption>
    </figure>
  )
}

function WeekSheet({
  tide,
  open,
  onOpenChange,
}: {
  readonly tide: Tide
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}) {
  const days = pastWeek(tide.minute, useLiveTasks(tide.plan))
  const totals = weekTotals(days)
  const top = Math.max(...totals.categories.map(({ focused }) => focused), 1)
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={cx(LOOK.tokens, styles.scrim)} />
        <Dialog.Popup className={cx(LOOK.tokens, styles.sheet)}>
          <div className={styles.sheetHead}>
            <Dialog.Title>The past seven days</Dialog.Title>
            <Dialog.Close className={styles.close} aria-label="Close">
              <IconX aria-hidden="true" size={22} />
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles.lead}>
            You focused for {duration(totals.focused)} of the {duration(totals.planned)} you
            planned, and finished {totals.done} of {totals.tasks} tasks.
          </Dialog.Description>
          <Swell days={days} />
          <table className={styles.days}>
            <caption className={hidden}>Each day, planned, focused and done</caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Planned</th>
                <th scope="col">Focused</th>
                <th scope="col">Tasks done</th>
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.date.getTime()}>
                  <th scope="row">{day.isToday ? "Today so far" : weekday(day.date)}</th>
                  <td>{duration(day.planned)}</td>
                  <td>{duration(day.focused)}</td>
                  <td>
                    {day.done} of {day.tasks.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className={styles.sheetSub}>Where the focus went</h3>
          <ul className={styles.currents}>
            {totals.categories.map(({ id, name, focused }) => (
              <li key={id} data-category={id}>
                <CategoryIcon category={id} />
                <span>{name}</span>
                <span className={styles.current} aria-hidden="true">
                  <span style={{ width: `${(focused / top) * 100}%` }} />
                </span>
                <span className={styles.amount}>{duration(focused)}</span>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** The thin line under the date: how much of the day's plan has been focused. */
function DayLine({ tide }: { readonly tide: Tide }) {
  const focused = useFocusedToday(tide.plan)
  const { planned } = tide.totals
  const share = planned === 0 ? 0 : Math.min(1, focused / planned)
  return (
    <div className={styles.dayLine}>
      <div className={styles.line} aria-hidden="true">
        <span style={{ transform: `scaleX(${share})` }} />
      </div>
      <p>
        {duration(Math.floor(focused))} focused of {duration(planned)} planned
      </p>
    </div>
  )
}

const LOOK: Look = {
  tokens: `${styles.tokens} ${fonts}`,
  mark: (category) => <CategoryIcon category={category} />,
}

/** The whole vision: the river of the day, the shelf, the filling focus card and the swell. */
export function Shore() {
  const [view, show] = useView(VIEWS, "day")
  const narrow = useMedia("(max-width: 899px)")
  const band = useRef<HTMLElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const tide = useTide({
    shelf: "shelf",
    overlap: "aside",
    settle: { duration: 620, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" },
    scroller,
    minuteAt: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const day = surface.current?.getBoundingClientRect()
      if (box === undefined || day === undefined) return null
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
      return range.from + ((x - day.left) / day.width) * (range.to - range.from)
    },
    showDay: () => {
      if (narrow)
        band.current?.scrollIntoView({
          block: "start",
          behavior: reducedMotion() ? "instant" : "smooth",
        })
    },
  })
  const { range, drag } = tide
  const carried = tide.taskOf(drag?.id)
  return (
    <Kit tide={tide} look={LOOK}>
      <div className={cx(styles.root, LOOK.tokens)}>
        <header className={styles.top}>
          <h1>
            <span>{weekday(tide.minute)}</span> <small>{dayMonth(tide.minute)}</small>
          </h1>
          <div className={styles.tools}>
            <Link href="/" prefetch={false} className={styles.brand}>
              Tide
            </Link>
            <button type="button" className={styles.secondary} onClick={() => show("week", false)}>
              <IconRipple aria-hidden="true" size={20} />
              <span className={styles.toolLabel}>Weekly review</span>
            </button>
            <button type="button" className={styles.primary} onClick={tide.openAdd}>
              <IconPlus aria-hidden="true" size={20} />
              <span className={styles.toolLabel}>Add task</span>
            </button>
          </div>
          <DayLine tide={tide} />
        </header>
        <main className={styles.main}>
          <River tide={tide} band={band} scroller={scroller} surface={surface} />
          <FocusCard tide={tide} />
          <Shelf tide={tide} />
        </main>
        {carried === null ? null : (
          <div
            ref={tide.ghostRef}
            aria-hidden="true"
            className={styles.ghost}
            data-category={carried.category}
          >
            <CategoryIcon category={carried.category} />
            <span>{carried.title}</span>
          </div>
        )}
      </div>
      <WeekSheet
        tide={tide}
        open={view === "week"}
        onOpenChange={(open) => show(open ? "week" : "day", false)}
      />
    </Kit>
  )
}
