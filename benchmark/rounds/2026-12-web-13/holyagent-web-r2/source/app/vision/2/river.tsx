"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Meter } from "@base-ui/react/meter"
import { Popover } from "@base-ui/react/popover"
import {
  IconChevronLeft,
  IconChevronRight,
  IconCurrentLocation,
  IconPlus,
  IconRipple,
  IconX,
} from "@tabler/icons-react"
import Link from "next/link"
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react"

import type { Task } from "../../tide/data"
import {
  BEST_DAY,
  categoryName,
  DAY_END,
  DAY_START,
  TODAY,
  WEEK,
  WEEK_CATEGORIES,
  WEEK_TOTALS,
} from "../../tide/data"
import { comeIntoView, scrollBehavior, useListGlide } from "../../tide/motion"
import {
  CategoryIcon,
  describeTask,
  Digits,
  DragGhost,
  Hidden,
  PlacingBar,
  SpeedToggle,
  type TaskAction,
  taskActions,
  TimerControls,
  Toasts,
} from "../../tide/parts"
import { TaskEditor, useEditor } from "../../tide/task-editor"
import { clockTime, duration, progress, remaining, span } from "../../tide/time"
import { usePlacing } from "../../tide/use-placing"
import { type Tide, useTide } from "../../tide/use-tide"
import { sans, serif } from "./fonts"

import s from "./river.module.css"

const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => index + 6)
const FULL = DAY_END - DAY_START
const theme = `${serif.variable} ${sans.variable} ${s["theme"]}`

/** A place along the river, in hours from its source. */
const hours = (minutes: number) => ({ "--at": (minutes - DAY_START) / 60 }) as CSSProperties
const stretch = (start: number, minutes: number) =>
  ({ "--at": (start - DAY_START) / 60, "--long": minutes / 60 }) as CSSProperties

/** Vision 2: tasks afloat on the hours, chips on the bank and a timer that fills with water. */
export function River() {
  const tide = useTide()
  const editor = useEditor()
  const [openId, setOpenId] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const river = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLUListElement>(null)

  const placing = usePlacing(tide, {
    taken: "nearest",
    settle: { duration: 560, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
    scroller,
    axis: "x",
    onBegin: () => {
      setOpenId(null)
      comeIntoView(scroller)
    },
    locate: (x, y, _task, grab) => {
      const box = scroller.current?.getBoundingClientRect()
      const inner = river.current?.getBoundingClientRect()
      if (box === undefined || inner === undefined) return null
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
      return DAY_START + ((x - Math.min(grab.x, 48) - inner.left) / inner.width) * FULL
    },
  })
  useListGlide(shelf, tide.waiting.map(({ id }) => id).join(), {
    duration: 420,
    easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
  })

  /** Brings a moment of the day into the band, a third of the way in. */
  const showMinute = (minutes: number, behavior: ScrollBehavior) => {
    const box = scroller.current
    const inner = river.current
    if (box === null || inner === null) return
    const left = ((minutes - DAY_START) / FULL) * inner.offsetWidth
    box.scrollTo({ left: left - box.clientWidth * 0.3, behavior })
  }
  useEffect(() => {
    showMinute(TODAY.clockStart / 60, "instant")
  }, [])

  const preview = placing.placing
  const keysStart = preview?.mode === "keys" ? preview.start : null
  useEffect(() => {
    if (keysStart !== null) showMinute(keysStart, scrollBehavior())
  }, [keysStart])

  const drift = (direction: -1 | 1) => {
    const box = scroller.current
    box?.scrollBy({ left: direction * box.clientWidth * 0.6, behavior: scrollBehavior() })
  }

  const { totals, timed, timer } = tide
  const share = totals.planned === 0 ? 0 : (totals.focused / totals.planned) * 100
  const item = (task: Task) => ({
    task,
    open: openId === task.id,
    onOpen: (open: boolean) => {
      setOpenId(open ? task.id : null)
      if (open) tide.select(task.id)
    },
    actions: taskActions(task, {
      tide,
      placing,
      edit: editor.edit,
      words: { place: "Set afloat", unschedule: "Back to shelf" },
    }),
  })

  return (
    <div className={`${theme} ${s["page"]}`}>
      <header className={s["head"]}>
        <h1 className={s["date"]}>
          {TODAY.weekday}, {TODAY.day} {TODAY.month}
        </h1>
        <nav className={s["nav"]} aria-label="Tide">
          <Link href="/" prefetch={false} className={s["brand"]}>
            Tide
          </Link>
          <WeekSheet />
          <button type="button" className={s["primary"]} onClick={editor.create}>
            <IconPlus size={18} stroke={2} aria-hidden="true" />
            New task
          </button>
        </nav>
        <Meter.Root value={share} className={s["plan"]} aria-valuetext={`${Math.round(share)}%`}>
          <Meter.Track className={s["planTrack"]}>
            <Meter.Indicator className={s["planFill"]} />
          </Meter.Track>
          <Meter.Label className={s["planLabel"]}>
            {duration(totals.focused)} focused of {duration(totals.planned)} planned, {totals.done}{" "}
            of {totals.tasks} tasks done
          </Meter.Label>
        </Meter.Root>
      </header>

      <main className={s["main"]}>
        <section className={s["band"]} aria-labelledby="v2-day">
          <div className={s["bandHead"]}>
            <h2 id="v2-day">The day</h2>
            <div className={s["drift"]}>
              <button type="button" className={s["button"]} onClick={() => drift(-1)}>
                <IconChevronLeft size={18} stroke={1.75} aria-hidden="true" />
                Earlier
              </button>
              <button
                type="button"
                className={s["button"]}
                onClick={() => showMinute(tide.now, scrollBehavior())}
              >
                <IconCurrentLocation size={18} stroke={1.75} aria-hidden="true" />
                Now
              </button>
              <button type="button" className={s["button"]} onClick={() => drift(1)}>
                Later
                <IconChevronRight size={18} stroke={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className={s["water"]} aria-hidden="true">
            <span className={s["swellBack"]} />
            <span className={s["swell"]} />
          </div>
          <section
            className={s["scroller"]}
            ref={scroller}
            // A region that scrolls has to be reachable with the keyboard.
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
            aria-label="Hours of the day, 06:00 to 24:00"
          >
            <div className={s["river"]} ref={river}>
              <div aria-hidden="true">
                {HOURS.map((hour) => (
                  <span
                    key={hour}
                    className={s["hour"]}
                    data-near={Math.abs(hour * 60 - tide.now) < 16}
                    style={hours(hour * 60)}
                  >
                    {clockTime(hour * 60)}
                  </span>
                ))}
              </div>
              <div className={s["now"]} style={hours(tide.now)}>
                <span>
                  <Hidden>Now </Hidden>
                  {clockTime(tide.now)}
                </span>
              </div>
              <div aria-hidden="true">
                {tide.scheduled.map((task) => (
                  <span
                    key={task.id}
                    className={s["deep"]}
                    style={stretch(task.start ?? 0, task.minutes * progress(task))}
                  >
                    <span className={s["deepSwell"]} />
                  </span>
                ))}
              </div>
              <ol className={s["blocks"]}>
                {tide.scheduled.map((task, index) => (
                  <li
                    key={task.id}
                    data-block={task.id}
                    data-low={index % 2 === 1}
                    data-lifted={preview?.task.id === task.id}
                    className={s["berth"]}
                    style={stretch(task.start ?? 0, task.minutes)}
                  >
                    <TaskPopover {...item(task)}>
                      <Popover.Trigger
                        data-task={task.id}
                        data-kind={task.category}
                        data-done={task.done}
                        data-live={timer?.taskId === task.id}
                        data-size={
                          task.minutes <= 15 ? "tiny" : task.minutes <= 30 ? "small" : "wide"
                        }
                        className={s["block"]}
                        onPointerDown={placing.hold(task)}
                      >
                        <CategoryIcon category={task.category} size={18} />
                        <span className={s["blockTitle"]}>{task.title}</span>
                        <span className={s["blockTime"]} aria-hidden="true">
                          {span(task.start ?? 0, task.minutes)}
                        </span>
                        <Hidden>, {describeTask(task)}</Hidden>
                      </Popover.Trigger>
                    </TaskPopover>
                  </li>
                ))}
              </ol>
              {preview !== null && preview.start !== null ? (
                <div
                  className={s["preview"]}
                  aria-hidden="true"
                  style={stretch(preview.start, preview.task.minutes)}
                >
                  {clockTime(preview.start)}
                </div>
              ) : null}
            </div>
          </section>
          <PlacingBar
            api={placing}
            place="Set down"
            classes={{
              bar: s["placing"],
              text: s["placingText"],
              button: s["button"],
              primary: s["primary"],
            }}
          />
        </section>

        <section
          className={s["shelf"]}
          aria-labelledby="v2-shelf"
          data-shelf=""
          data-over={preview?.toShelf === true}
        >
          <h2 id="v2-shelf">On the bank</h2>
          <ul className={s["chips"]} ref={shelf}>
            {tide.waiting.map((task) => (
              <li key={task.id} data-flip={task.id} data-lifted={preview?.task.id === task.id}>
                <TaskPopover {...item(task)}>
                  <Popover.Trigger
                    data-task={task.id}
                    data-kind={task.category}
                    data-done={task.done}
                    className={s["chip"]}
                    onPointerDown={placing.hold(task)}
                  >
                    <CategoryIcon category={task.category} size={18} />
                    <span className={s["chipTitle"]}>{task.title}</span>
                    <Hidden>, {categoryName(task.category)}, </Hidden>
                    <span className={s["chipTime"]}>{duration(task.minutes)}</span>
                    {task.done ? <Hidden>, done</Hidden> : null}
                  </Popover.Trigger>
                </TaskPopover>
              </li>
            ))}
          </ul>
          {tide.waiting.length === 0 ? (
            <p className={s["quiet"]}>
              Everything is afloat. Drag a block back here to let it wait.
            </p>
          ) : null}
        </section>

        <section className={s["focus"]} aria-labelledby="v2-focus">
          {timed === undefined ? (
            <>
              <h2 id="v2-focus">Focus</h2>
              <p className={s["quiet"]}>Choose a block or a chip to time it.</p>
            </>
          ) : (
            <FocusCard tide={tide} task={timed} />
          )}
        </section>
      </main>

      <DragGhost api={placing} className={s["ghost"]} fit={false}>
        {preview === null ? null : (
          <span className={s["chip"]} data-kind={preview.task.category}>
            <CategoryIcon category={preview.task.category} size={18} />
            <span className={s["chipTitle"]}>{preview.task.title}</span>
            <span className={s["chipTime"]}>
              {preview.start === null ? duration(preview.task.minutes) : clockTime(preview.start)}
            </span>
          </span>
        )}
      </DragGhost>
      <TaskEditor
        tide={tide}
        editor={editor}
        classes={{ ...s, theme }}
        mark={(category) => <CategoryIcon category={category} size={18} />}
      />
      <Toasts
        classes={{ viewport: `${theme} ${s["toasts"]}`, toast: s["toast"], undo: s["undo"] }}
      />
    </div>
  )
}

/** The row of actions a block or a chip opens. It floats, so nothing under it moves. */
function TaskPopover({
  task,
  open,
  onOpen,
  actions,
  children,
}: {
  readonly task: Task
  readonly open: boolean
  readonly onOpen: (open: boolean) => void
  readonly actions: ReadonlyArray<TaskAction>
  readonly children: ReactNode
}) {
  // An action that moves the keyboard on (to the placing bar or the editor) must keep it there.
  const comeBack = useRef(true)
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        comeBack.current = true
        onOpen(next)
      }}
    >
      {children}
      <Popover.Portal className={theme}>
        <Popover.Positioner sideOffset={10} collisionPadding={12} className={s["popLayer"]}>
          <Popover.Popup
            className={s["pop"]}
            finalFocus={() => (comeBack.current ? undefined : false)}
          >
            <Popover.Title className={s["popTitle"]}>{task.title}</Popover.Title>
            <Popover.Description className={s["popText"]}>{describeTask(task)}</Popover.Description>
            <div className={s["popActions"]}>
              {actions.map(({ id, label, icon: Icon, run }) => (
                <button
                  key={id}
                  type="button"
                  className={id === "start" ? s["primary"] : s["button"]}
                  onClick={() => {
                    comeBack.current = id === "done" || id === "start"
                    onOpen(false)
                    run()
                  }}
                >
                  <Icon size={18} stroke={1.75} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** The timer: the task, the time left and a band of water that rises as it is focused. */
function FocusCard({ tide, task }: { readonly tide: Tide; readonly task: Task }) {
  const quarters = task.minutes / 15
  return (
    <>
      <div className={s["focusHead"]}>
        <div>
          <h2 id="v2-focus">{task.title}</h2>
          <p className={s["quiet"]}>
            {task.start === null
              ? `On the bank, ${duration(task.minutes)}`
              : span(task.start, task.minutes)}
          </p>
        </div>
        <SpeedToggle tide={tide} className={s["speed"]} />
      </div>
      <div className={s["timerRow"]}>
        <Digits seconds={remaining(task)} className={s["numerals"]} />
        <div className={s["controls"]}>
          <TimerControls
            tide={tide}
            task={task}
            classes={{ primary: s["primary"], stop: s["button"] }}
            size={18}
          />
        </div>
      </div>
      <div className={s["basin"]} data-live={tide.running && tide.timer?.taskId === task.id}>
        <span
          className={s["fill"]}
          aria-hidden="true"
          hidden={task.focused === 0}
          style={{ transform: `translateX(${(progress(task) - 1) * 100}%)` }}
        >
          <span className={s["edge"]} />
        </span>
        <span className={s["quarters"]} aria-hidden="true">
          {Array.from({ length: quarters - 1 }, (_, index) => (
            <span key={index + 1} style={{ left: `${((index + 1) / quarters) * 100}%` }} />
          ))}
        </span>
        <span className={s["basinText"]}>
          <span>{duration(Math.floor(task.focused / 60))} focused</span>
          <output className={s["finished"]}>
            {tide.finished?.id === task.id ? "The tide is in" : ""}
          </output>
          <span>{duration(task.minutes)}</span>
        </span>
      </div>
    </>
  )
}

/** Points across the week as one smooth line, flat where it turns so it never overshoots. */
const swell = (values: ReadonlyArray<number>, most: number) => {
  const points = values.map((value, index) => ({
    x: ((index + 0.5) / values.length) * 100,
    y: 100 - (value / most) * 88,
  }))
  const first = points[0]
  const last = points.at(-1)
  if (first === undefined || last === undefined) return ""
  const curve = points
    .slice(1)
    .map((point, index) => {
      const before = points[index] ?? point
      const middle = (before.x + point.x) / 2
      return `C${middle} ${before.y} ${middle} ${point.y} ${point.x} ${point.y}`
    })
    .join(" ")
  return `M0 ${first.y} L${first.x} ${first.y} ${curve} L100 ${last.y}`
}

/** The week: a sheet from the side, with the focused time as one swell. */
function WeekSheet() {
  const most = WEEK_TOTALS.mostPlanned
  const focused = swell(
    WEEK.map((day) => day.focused),
    most,
  )
  const planned = swell(
    WEEK.map((day) => day.planned),
    most,
  )
  return (
    <Dialog.Root>
      <Dialog.Trigger className={s["button"]}>
        <IconRipple size={18} stroke={1.75} aria-hidden="true" />
        Last week
      </Dialog.Trigger>
      <Dialog.Portal className={theme}>
        <Dialog.Backdrop className={s["backdrop"]} />
        <Dialog.Popup className={s["sheet"]}>
          <Dialog.Title className={s["sheetTitle"]}>Last week</Dialog.Title>
          <Dialog.Description className={s["quiet"]}>
            {WEEK_TOTALS.range}. {duration(WEEK_TOTALS.focused)} focused of{" "}
            {duration(WEEK_TOTALS.planned)} planned, and {WEEK_TOTALS.done} of {WEEK_TOTALS.tasks}{" "}
            tasks done. High water was {BEST_DAY.weekday}.
          </Dialog.Description>
          <Dialog.Close className={s["close"]} aria-label="Close">
            <IconX size={20} stroke={1.75} aria-hidden="true" />
          </Dialog.Close>
          <div className={s["chart"]} aria-hidden="true">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
              <path className={s["area"]} d={`${focused} V100 H0 Z`} />
              <path className={s["crest"]} d={focused} />
              <path className={s["plannedLine"]} d={planned} />
            </svg>
            {WEEK.map((day, index) => (
              <span
                key={day.id}
                className={s["buoy"]}
                style={{
                  left: `${((index + 0.5) / 7) * 100}%`,
                  bottom: `${(day.focused / most) * 88}%`,
                }}
              />
            ))}
          </div>
          <div className={s["days"]} aria-hidden="true">
            {WEEK.map((day) => (
              <span key={day.id}>{day.short}</span>
            ))}
          </div>
          <p className={s["legend"]} aria-hidden="true">
            <span data-key="focused">Focused</span>
            <span data-key="planned">Planned</span>
          </p>
          <table className={s["table"]}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {WEEK.map((day) => (
                <tr key={day.id}>
                  <th scope="row">{day.weekday}</th>
                  <td>{duration(day.focused)}</td>
                  <td>{duration(day.planned)}</td>
                  <td>
                    {day.done} of {day.tasks.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className={s["sheetHead"]}>Where the focus went</h3>
          <ul className={s["shares"]}>
            {WEEK_CATEGORIES.map(({ id, name, focused: minutes }) => (
              <li key={id} data-kind={id}>
                <CategoryIcon category={id} size={18} />
                {name}
                <span>{duration(minutes)}</span>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
