"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Menu } from "@base-ui/react/menu"
import { Meter } from "@base-ui/react/meter"
import {
  IconArrowBackUp,
  IconArrowsHorizontal,
  IconArrowUp,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconRipple,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import Link from "next/link"
import { type MouseEvent, type RefObject, useEffect, useRef, useState } from "react"

import {
  type Category,
  CATEGORY_NAMES,
  DAY_END,
  DAY_START,
  pastWeek,
  summarizeWeek,
  type Task,
} from "../../tide/data"
import { useTaskDrag } from "../../tide/drag"
import { CATEGORY_ICONS } from "../../tide/icons"
import {
  Announcer,
  cx,
  Digits,
  FocusControls,
  Hidden,
  PlaceBar,
  SpeedSwitch,
  Stage,
  TaskDialog,
  Tip,
  useEditor,
  useTheme,
} from "../../tide/kit"
import { reveal, scrollRegion, useOpenAt, useShift } from "../../tide/motion"
import {
  describe,
  nearestFree,
  type Planner,
  progress,
  remaining,
  snap,
  usePlanner,
} from "../../tide/planner"
import { clock, length, month, span, weekday } from "../../tide/time"

import styles from "./river.module.css"

/** The width of an hour on the river: the shortest task, a quarter of it, still holds its name. */
const HOUR = 256
const ACTIONS_WIDTH = 348
const FLOAT = { duration: 700, easing: "cubic-bezier(0.3, 0, 0.1, 1)" }
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => index)

const offset = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR

export function River({ fonts }: { readonly fonts: string }) {
  return <Stage theme={cx(styles.theme, fonts)} day={Day} />
}

function Mark({ category, size = 18 }: { readonly category: Category; readonly size?: number }) {
  const Icon = CATEGORY_ICONS[category]
  return <Icon size={size} stroke={1.75} aria-hidden="true" />
}

const mark = (category: Category) => <Mark category={category} />

/** One stretch of water whose edge is a row of even waves, drawn wide enough to drift. */
function Water({ className }: { readonly className: string | undefined }) {
  return (
    <svg className={className} viewBox="0 0 1600 40" preserveAspectRatio="none" aria-hidden="true">
      <path
        d={`M0 20 ${Array.from({ length: 8 }, () => "q50 -18 100 0 t100 0").join(" ")} V40 H0 Z`}
      />
    </svg>
  )
}

function Day({ today }: { readonly today: Date }) {
  const planner = usePlanner(today)
  const editor = useEditor()
  const band = useRef<HTMLElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)

  const startAt = (x: number, id: string) => {
    const task = planner.tasks.find((item) => item.id === id)
    const left = track.current?.getBoundingClientRect().left
    if (task === undefined || left === undefined) return null
    const start = snap(DAY_START + ((x - left) / HOUR) * 60, task.duration)
    return nearestFree(planner.tasks, id, task.duration, start)
  }

  const { drag, ghostRef, handle } = useTaskDrag({
    locate: (held, id) => {
      const box = scroller.current?.getBoundingClientRect()
      const inside =
        box !== undefined &&
        held.x > box.left &&
        held.x < box.right &&
        held.y > box.top &&
        held.y < box.bottom
      return inside ? startAt(held.left, id) : null
    },
    drop: planner.schedule,
    // On a narrow screen the shelf can lie a scroll away from the band, so the band comes to it.
    lift: () => band.current?.scrollIntoView({ block: "nearest" }),
    scroller,
    axis: "x",
    landing: FLOAT,
  })
  const dragged = planner.tasks.find((task) => task.id === drag?.id)

  const place = (id: string) => {
    if (planner.beginPlacing(id)) band.current?.scrollIntoView({ block: "nearest" })
  }

  const slot =
    dragged !== undefined && drag !== null && drag.start !== null
      ? { task: dragged, start: drag.start }
      : planner.placing
  const { stats } = planner
  const share = stats.planned === 0 ? 0 : Math.min(1, stats.focused / stats.planned)

  const drift = (direction: -1 | 1) =>
    scroller.current?.scrollBy({
      left: direction * Math.max(HOUR, scroller.current.clientWidth * 0.6),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    })

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.date}>
          {weekday(today)}, {today.getDate()} {month(today)}
        </h1>
        <div className={styles.tools}>
          <Link href="/" prefetch={false} className={styles.brand}>
            <IconRipple size={20} aria-hidden="true" /> Tide
          </Link>
          <Review today={today} />
          <button type="button" className={styles.soft} data-focus="home" onClick={editor.add}>
            <IconPlus size={18} aria-hidden="true" /> New task
          </button>
        </div>
      </header>

      <div className={styles.course}>
        <Meter.Root
          value={share * 100}
          className={styles.meter}
          aria-label="Focused of today’s plan"
        >
          <Meter.Track className={styles.meterTrack}>
            <Meter.Indicator className={styles.meterFill} />
          </Meter.Track>
          <span className={styles.meterText}>
            {length(stats.focused)} of {length(stats.planned)} focused, {stats.done} of{" "}
            {stats.total} tasks done
          </span>
        </Meter.Root>
        <div className={styles.moves}>
          <button type="button" className={styles.soft} onClick={() => drift(-1)}>
            <IconChevronLeft size={18} aria-hidden="true" /> Earlier
          </button>
          <button
            type="button"
            className={styles.soft}
            onClick={() =>
              scrollRegion(scroller.current, {
                left: offset(planner.now) - (scroller.current?.clientWidth ?? 0) / 3,
              })
            }
          >
            Now
          </button>
          <button type="button" className={styles.soft} onClick={() => drift(1)}>
            Later <IconChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      <section className={styles.band} ref={band} aria-label="Today’s timeline">
        <Water className={styles.waterBack} />
        <Flow
          planner={planner}
          scroller={scroller}
          track={track}
          slot={slot}
          dragged={drag?.id}
          handle={handle}
          startAt={startAt}
          onPlace={place}
          onEdit={editor.edit}
        />
        <Water className={styles.waterFront} />
        {planner.placing !== null && (
          <PlaceBar planner={planner} key={planner.placing.task.id} className={styles.placeBar} />
        )}
      </section>

      <div className={styles.below}>
        <Focus planner={planner} />
        <Shelf
          planner={planner}
          dragged={drag?.id}
          handle={handle}
          onPlace={place}
          onEdit={editor.edit}
        />
      </div>

      {dragged !== undefined && (
        <div
          ref={ghostRef}
          className={cx(styles.block, styles.ghost)}
          data-category={dragged.category}
          data-short={dragged.duration < 30 || undefined}
          style={{ width: offset(DAY_START + dragged.duration) - 6 }}
          aria-hidden="true"
        >
          <Mark category={dragged.category} />
          <strong>{dragged.title}</strong>
        </div>
      )}
      <Announcer planner={planner} />
      <TaskDialog planner={planner} editor={editor} mark={mark} />
    </main>
  )
}

type Handle = ReturnType<typeof useTaskDrag>["handle"]

function Flow({
  planner,
  scroller,
  track,
  slot,
  dragged,
  handle,
  startAt,
  onPlace,
  onEdit,
}: {
  readonly planner: Planner
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly track: RefObject<HTMLDivElement | null>
  readonly slot: { readonly task: Task; readonly start: number } | null
  readonly dragged: string | undefined
  readonly handle: Handle
  readonly startAt: (x: number, id: string) => number | null
  readonly onPlace: (id: string) => void
  readonly onEdit: (id: string) => void
}) {
  const { placing, now, selected } = planner
  useOpenAt(scroller, ({ clientWidth }) => ({ left: offset(now) - clientWidth / 3 }))

  const from = placing === null ? null : offset(placing.start)
  const size = placing === null ? 0 : offset(DAY_START + placing.task.duration)
  useEffect(() => {
    if (from !== null) reveal(scroller.current, "x", from, from + size)
  }, [from, size, scroller])

  // A selected block brings its row of actions fully into view with it.
  const shown = selected?.start ?? null
  useEffect(() => {
    if (shown === null) return
    const left = Math.min(offset(shown), offset(DAY_END) - ACTIONS_WIDTH)
    reveal(scroller.current, "x", left, left + ACTIONS_WIDTH, 8)
  }, [shown, scroller])

  const pick = (event: MouseEvent) => {
    if (placing === null) return
    const start = startAt(event.clientX - size / 2, placing.task.id)
    if (start !== null) planner.placeNear(start)
  }

  return (
    <div className={styles.scroller} ref={scroller}>
      {/* A press picks the slot while one is chosen; the bar's buttons and arrow keys do the same. */}
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events */}
      <div className={styles.track} ref={track} style={{ width: offset(DAY_END) }} onClick={pick}>
        <div aria-hidden="true">
          {HOURS.map((index) => (
            <span key={index} className={styles.hour} style={{ left: index * HOUR }}>
              {clock(DAY_START + index * 60)}
            </span>
          ))}
          {planner.scheduled.map((task) => (
            <span
              key={task.id}
              className={styles.depth}
              data-running={planner.timer?.id === task.id || undefined}
              style={{
                left: offset(task.start ?? 0) + 3,
                width: offset(DAY_START + task.duration) - 6,
                transform: `scaleX(${progress(task)})`,
              }}
            />
          ))}
          {now >= DAY_START && (
            <span className={styles.now} style={{ left: offset(now) }}>
              <span>{clock(now)}</span>
            </span>
          )}
        </div>
        <ol className={styles.blocks}>
          {planner.scheduled.map((task) => {
            const left = offset(task.start ?? 0)
            const chosen = selected?.id === task.id
            return (
              <li key={task.id}>
                <button
                  type="button"
                  className={styles.block}
                  data-block={task.id}
                  data-focus={task.id}
                  data-category={task.category}
                  data-done={task.done || undefined}
                  data-short={task.duration < 30 || undefined}
                  data-running={planner.timer?.id === task.id || undefined}
                  data-dragged={dragged === task.id || placing?.task.id === task.id || undefined}
                  aria-expanded={chosen}
                  style={{ left: left + 3, width: offset(DAY_START + task.duration) - 6 }}
                  onClick={() => planner.select(chosen ? null : task.id)}
                  {...handle(task.id)}
                >
                  {task.done ? (
                    <IconCheck size={18} stroke={2.25} aria-hidden="true" />
                  ) : (
                    <Mark category={task.category} />
                  )}
                  <strong>{task.title}</strong>
                  <small aria-hidden="true">
                    {task.duration < 45
                      ? clock(task.start ?? 0)
                      : span(task.start ?? 0, task.duration)}
                  </small>
                  <Hidden>
                    {describe(task).slice(task.title.length)}, {CATEGORY_NAMES[task.category]}
                  </Hidden>
                </button>
                {chosen && placing === null && dragged === undefined && (
                  <Actions
                    planner={planner}
                    task={task}
                    left={Math.min(left, offset(DAY_END) - ACTIONS_WIDTH)}
                    onPlace={onPlace}
                    onEdit={onEdit}
                  />
                )}
              </li>
            )
          })}
        </ol>
        {slot !== null && (
          <div
            className={styles.outline}
            style={{
              transform: `translateX(${offset(slot.start)}px)`,
              width: offset(DAY_START + slot.task.duration),
            }}
            aria-hidden="true"
          >
            <span>{clock(slot.start)}</span>
          </div>
        )}
      </div>
    </div>
  )
}

/** The row under a block. It opens into the water below, so nothing under the band moves. */
function Actions({
  planner,
  task,
  left,
  onPlace,
  onEdit,
}: {
  readonly planner: Planner
  readonly task: Task
  readonly left: number
  readonly onPlace: (id: string) => void
  readonly onEdit: (id: string) => void
}) {
  const running = planner.timer?.id === task.id && planner.running
  return (
    <fieldset className={styles.actions} style={{ left }} aria-label={`Actions for ${task.title}`}>
      <button type="button" onClick={() => planner.toggleDone(task.id)}>
        <IconCheck size={20} aria-hidden="true" /> {task.done ? "Reopen" : "Done"}
      </button>
      <button type="button" onClick={() => (running ? planner.pause() : planner.start(task.id))}>
        {running ? (
          <IconPlayerPause size={20} aria-hidden="true" />
        ) : (
          <IconPlayerPlay size={20} aria-hidden="true" />
        )}{" "}
        {running ? "Pause" : "Focus"}
      </button>
      <button type="button" onClick={() => onPlace(task.id)}>
        <IconArrowsHorizontal size={20} aria-hidden="true" /> Move
      </button>
      <button type="button" onClick={() => planner.unschedule(task.id)}>
        <IconArrowBackUp size={20} aria-hidden="true" /> Shelf
      </button>
      <button type="button" onClick={() => onEdit(task.id)}>
        <IconPencil size={20} aria-hidden="true" /> Edit
      </button>
      <button type="button" onClick={() => planner.remove(task.id)}>
        <IconTrash size={20} aria-hidden="true" /> Remove
      </button>
    </fieldset>
  )
}

function Shelf({
  planner,
  dragged,
  handle,
  onPlace,
  onEdit,
}: {
  readonly planner: Planner
  readonly dragged: string | undefined
  readonly handle: Handle
  readonly onPlace: (id: string) => void
  readonly onEdit: (id: string) => void
}) {
  const theme = useTheme()
  const [menu, setMenu] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const { waiting } = planner
  useShift(list, waiting.map(({ id }) => id).join(), FLOAT)
  return (
    <section className={styles.shelf} aria-labelledby="shelf-title">
      <h2 id="shelf-title">On the shelf</h2>
      {waiting.length === 0 && (
        <p className={styles.empty}>The shelf is clear: every task is afloat on the day.</p>
      )}
      <ul className={styles.chips} ref={list}>
        {waiting.map((task) => (
          <li
            key={task.id}
            className={styles.chip}
            data-item={task.id}
            data-category={task.category}
            data-done={task.done || undefined}
            data-dragged={dragged === task.id || undefined}
            {...handle(task.id)}
          >
            <Menu.Root
              open={menu === task.id}
              onOpenChange={(open) => setMenu(open ? task.id : null)}
            >
              <Menu.Trigger
                className={styles.chipMain}
                data-focus={task.id}
                // A menu opens as the button goes down, which here may be the start of a drag.
                onMouseDown={(event) => event.preventBaseUIHandler()}
                onClick={(event) => {
                  event.preventBaseUIHandler()
                  setMenu(menu === task.id ? null : task.id)
                }}
              >
                <span className={styles.badge}>
                  {task.done ? (
                    <IconCheck size={18} stroke={2.25} aria-hidden="true" />
                  ) : (
                    <Mark category={task.category} />
                  )}
                </span>
                <strong>{task.title}</strong>
                <span>{length(task.duration)}</span>
                <Hidden>, {CATEGORY_NAMES[task.category]}</Hidden>
              </Menu.Trigger>
              <Menu.Portal className={theme}>
                <Menu.Positioner sideOffset={8} align="start" className={styles.positioner}>
                  <Menu.Popup className={styles.menu}>
                    <Menu.Item className={styles.menuItem} onClick={() => planner.start(task.id)}>
                      <IconPlayerPlay size={18} aria-hidden="true" /> Start focus
                    </Menu.Item>
                    <Menu.Item className={styles.menuItem} onClick={() => onPlace(task.id)}>
                      <IconArrowUp size={18} aria-hidden="true" /> Set afloat
                    </Menu.Item>
                    <Menu.Item
                      className={styles.menuItem}
                      onClick={() => planner.toggleDone(task.id)}
                    >
                      <IconCheck size={18} aria-hidden="true" /> {task.done ? "Reopen" : "Done"}
                    </Menu.Item>
                    <Menu.Item className={styles.menuItem} onClick={() => onEdit(task.id)}>
                      <IconPencil size={18} aria-hidden="true" /> Edit
                    </Menu.Item>
                    <Menu.Item className={styles.menuItem} onClick={() => planner.remove(task.id)}>
                      <IconTrash size={18} aria-hidden="true" /> Remove
                    </Menu.Item>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
            <Tip label="Set afloat">
              <button
                type="button"
                className={styles.launch}
                aria-label={`Set afloat: ${task.title}`}
                onClick={() => onPlace(task.id)}
              >
                <IconArrowUp size={18} aria-hidden="true" />
              </button>
            </Tip>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Whether an element is on the screen, so that a small copy can stand in for it when it is not. */
const useInView = (target: RefObject<HTMLElement | null>) => {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    if (target.current === null) return
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry?.isIntersecting ?? true),
      { threshold: 0.3 },
    )
    observer.observe(target.current)
    return () => observer.disconnect()
  }, [target])
  return visible
}

function Focus({ planner }: { readonly planner: Planner }) {
  const card = useRef<HTMLElement>(null)
  const visible = useInView(card)
  const { active, running } = planner
  const task = active ?? planner.selected ?? planner.next
  const status = planner.timer?.status
  return (
    <section className={styles.focus} ref={card} aria-labelledby="focus-title">
      {task === undefined ? (
        <>
          <h2 id="focus-title">Focus</h2>
          <p className={styles.empty}>Set a task afloat, then start its focus here.</p>
        </>
      ) : (
        <>
          <div className={styles.focusHead}>
            <h2 id="focus-title">{task.title}</h2>
            <p>
              {task.start === null ? "On the shelf" : span(task.start, task.duration)}
              {status === "paused" && ", paused"}
              {status === "up" && ", time is up"}
            </p>
          </div>
          <div className={styles.basin} data-running={running || undefined}>
            <span
              className={styles.fill}
              style={{ transform: `translateX(${(progress(task) - 1) * 100}%)` }}
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 320" preserveAspectRatio="none">
                <path d="M0 0 H12 q10 20 0 40 t0 40 t0 40 t0 40 t0 40 t0 40 t0 40 t0 40 H0 Z" />
              </svg>
            </span>
            <Digits seconds={remaining(task)} className={styles.numerals} />
          </div>
          <div className={styles.controls}>
            <FocusControls
              planner={planner}
              task={task}
              primary={styles.primary}
              quiet={styles.soft}
            />
            <SpeedSwitch planner={planner} />
          </div>
        </>
      )}
      {active !== undefined && !visible && (
        <div className={styles.floating}>
          <Digits seconds={remaining(active)} className={styles.floatingTime} />
          <span>{active.title}</span>
          <button
            type="button"
            className={styles.primary}
            onClick={running ? planner.pause : planner.resume}
          >
            {running ? "Pause" : "Resume"}
          </button>
        </div>
      )}
    </section>
  )
}

const CHART = { width: 520, height: 220, top: 36, floor: 184 }

/** A smooth line through the points, level at each one, so the swell never dips below a value. */
const swell = (points: ReadonlyArray<readonly [x: number, y: number]>) =>
  points
    .map(([x, y], index) => {
      const last = points[index - 1]
      if (last === undefined) return `M${x} ${y}`
      const middle = (last[0] + x) / 2
      return `C${middle} ${last[1]} ${middle} ${y} ${x} ${y}`
    })
    .join(" ")

function Review({ today }: { readonly today: Date }) {
  const theme = useTheme()
  const days = pastWeek(today)
  const week = summarizeWeek(days)
  const most = Math.max(...days.map((day) => day.planned))
  const place = (index: number, minutes: number) =>
    [
      32 + (index * (CHART.width - 64)) / (days.length - 1),
      CHART.floor - (minutes / most) * (CHART.floor - CHART.top),
    ] as const
  const focused = days.map((day, index) => place(index, day.focused))
  const planned = days.map((day, index) => place(index, day.planned))
  return (
    <Dialog.Root>
      <Dialog.Trigger className={styles.soft}>
        <IconRipple size={18} aria-hidden="true" /> Weekly review
      </Dialog.Trigger>
      <Dialog.Portal className={theme}>
        <Dialog.Backdrop className={styles.shade} />
        <Dialog.Popup className={styles.sheet}>
          <div className={styles.sheetHead}>
            <Dialog.Title className={styles.sheetTitle}>The week behind</Dialog.Title>
            <Dialog.Close className={styles.close} aria-label="Close">
              <IconX size={20} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles.lead}>
            You focused for {length(week.focused)} of the {length(week.planned)} you planned, and
            finished {week.done} of {week.tasks} tasks. {weekday(week.best.date)} carried the most.
          </Dialog.Description>
          <figure className={styles.chart}>
            <svg
              viewBox={`0 0 ${CHART.width} ${CHART.height}`}
              role="img"
              aria-label="Focused hours for each of the past seven days, with the planned hours as a dashed line. The table below has the figures."
            >
              <g className={styles.reveal}>
                <path
                  className={styles.area}
                  d={`${swell([[0, focused[0]?.[1] ?? 0], ...focused, [CHART.width, focused.at(-1)?.[1] ?? 0]])} V${CHART.floor} H0 Z`}
                />
                <path className={styles.plan} d={swell(planned)} />
                <path className={styles.crest} d={swell(focused)} />
                {days.map((day, index) => (
                  <g key={day.date.getTime()} data-best={day === week.best || undefined}>
                    <circle cx={focused[index]?.[0]} cy={focused[index]?.[1]} r="4" />
                    <text x={focused[index]?.[0]} y={(focused[index]?.[1] ?? 0) + 22}>
                      {(day.focused / 60).toFixed(1)}
                    </text>
                  </g>
                ))}
              </g>
              {days.map((day, index) => (
                <text key={day.date.getTime()} x={focused[index]?.[0]} y={CHART.height - 10}>
                  {weekday(day.date, "short")}
                </text>
              ))}
            </svg>
            <figcaption>
              <span className={styles.keyArea} /> Focused hours
              <span className={styles.keyPlan} /> Planned
            </figcaption>
          </figure>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.date.getTime()}>
                  <th scope="row">
                    {weekday(day.date)} {day.date.getDate()}
                  </th>
                  <td>{length(day.focused)}</td>
                  <td>{length(day.planned)}</td>
                  <td>
                    {day.done} of {day.tasks.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className={styles.where}>Where the focus went</h3>
          <ul className={styles.tides}>
            {week.categories.map((item) => (
              <li key={item.category} data-category={item.category}>
                <span className={styles.badge}>
                  <Mark category={item.category} />
                </span>
                {CATEGORY_NAMES[item.category]} <strong>{length(item.focused)}</strong>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
