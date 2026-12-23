"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Slider } from "@base-ui/react/slider"
import { Toolbar } from "@base-ui/react/toolbar"
import {
  IconArrowBackUp,
  IconArrowsHorizontal,
  IconChartAreaLine,
  IconChevronLeft,
  IconChevronRight,
  IconCircleCheck,
  IconCircleCheckFilled,
  IconFeather,
  IconHeartbeat,
  IconHome,
  IconMail,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconRipple,
  IconTrash,
  IconUsers,
  IconX,
} from "@tabler/icons-react"
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { FastClock, type FormTarget, NoticeBar, PlacingBar, TaskForm } from "../../lib/parts"
import {
  byStart,
  type CategoryId,
  categoryName,
  clockTime,
  countdown,
  cx,
  DAY_MINUTES,
  DAY_START,
  focusByCategory,
  HOURS,
  isScheduled,
  lengthText,
  progressOf,
  secondsLeft,
  spanText,
  summarize,
  type Task,
  TODAY,
  WEEK_LABEL,
  weekOf,
} from "../../lib/tide"
import { near, type Planner, prefersStill, usePlanner } from "../../lib/use-planner"
import { focusControl, type Tide, useTide } from "../../lib/use-tide"

import styles from "./tide-coming-in.module.css"

const ICONS = {
  deep: IconFeather,
  admin: IconMail,
  people: IconUsers,
  health: IconHeartbeat,
  home: IconHome,
} as const

function CategoryIcon({
  category,
  size = 18,
}: {
  readonly category: CategoryId
  readonly size?: number
}) {
  const Icon = ICONS[category]
  return <Icon size={size} stroke={1.6} aria-hidden="true" />
}

const share = (minutes: number) => `${((minutes - DAY_START) / DAY_MINUTES) * 100}%`
const width = (minutes: number) => `${(minutes / DAY_MINUTES) * 100}%`

export function TideComingIn({ fonts }: { readonly fonts: string }) {
  const tide = useTide()
  const [form, setForm] = useState<FormTarget>(null)
  const shelf = useRef<HTMLElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const rootClass = cx(fonts, styles["tokens"])

  const planner = usePlanner(tide, {
    list: shelf,
    scroller,
    axis: "x",
    landing: { duration: 520, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" },
    locate: ({ x, y, left, from }) => {
      if (surface.current === null || !near(scroller.current, x, y, 28)) return null
      const box = surface.current.getBoundingClientRect()
      return DAY_START + (((from === "list" ? x - 24 : left) - box.left) / box.width) * DAY_MINUTES
    },
  })

  const today = summarize(tide.tasks.filter(isScheduled))
  const waiting = tide.tasks.filter((task) => task.start === null)
  const ghostTask = tide.tasks.find((task) => task.id === planner.ghost?.id)

  return (
    <div
      className={cx(rootClass, styles["root"])}
      style={{ "--tick": tide.tickLength } as CSSProperties}
    >
      <header className={styles["head"]}>
        <h1>
          {TODAY.weekday}, {TODAY.date} {TODAY.month}
        </h1>
        <div className={styles["headButtons"]}>
          <WeekSheet tide={tide} rootClass={rootClass} />
          <button type="button" className={styles["pill"]} onClick={() => setForm({ task: null })}>
            <IconPlus size={18} stroke={1.8} aria-hidden="true" />
            Add a task
          </button>
        </div>
        <div className={styles["dayLine"]}>
          <span className={styles["dayLineTrack"]} aria-hidden="true">
            <span style={{ transform: `scaleX(${today.share})` }} />
          </span>
          <p>
            {lengthText(today.focused)} focused of {lengthText(today.planned)} planned
          </p>
        </div>
      </header>

      <main>
        <River tide={tide} planner={planner} surface={surface} scroller={scroller} />
        <div className={styles["dock"]}>
          {planner.placing === null ? (
            <Actions tide={tide} planner={planner} edit={(task) => setForm({ task })} />
          ) : (
            <PlacingBar
              planner={planner}
              styles={styles}
              words={{ earlier: "Earlier", later: "Later", confirm: "Set afloat" }}
            />
          )}
        </div>
        <div className={styles["lower"]}>
          <section ref={shelf} className={styles["shelf"]} aria-labelledby="river-shelf">
            <h2 id="river-shelf">On the bank</h2>
            <p className={styles["quiet"]}>
              {waiting.length === 0
                ? "Nothing is waiting. Drag a task here to take it off the water."
                : "Drag a task onto the water, or select it and set a time."}
            </p>
            <ul className={styles["chips"]}>
              {waiting.map((task) => (
                <li key={task.id} data-landing={task.id}>
                  <button
                    type="button"
                    className={cx(
                      styles["chip"],
                      task.done && styles["isDone"],
                      planner.preview?.id === task.id && styles["isMoving"],
                    )}
                    data-category={task.category}
                    data-task-button={task.id}
                    aria-pressed={tide.selected?.id === task.id}
                    onPointerDown={(event) => planner.grab(event, task, "list")}
                    onClick={() => tide.select(task.id)}
                  >
                    {task.done ? (
                      <IconCircleCheckFilled size={18} aria-hidden="true" />
                    ) : (
                      <CategoryIcon category={task.category} />
                    )}
                    <span className={styles["chipName"]}>{task.title}</span>
                    <span className={styles["chipLength"]}>
                      {lengthText(task.minutes)}
                      <span className="sr-only">
                        , {categoryName(task.category)}
                        {task.done && ", done"}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <FocusCard tide={tide} />
        </div>
      </main>

      {planner.ghost !== null && ghostTask !== undefined && (
        <div
          ref={planner.ghostRef}
          className={styles["ghost"]}
          data-category={ghostTask.category}
          aria-hidden="true"
          style={{
            width: planner.ghost.width,
            height: planner.ghost.height,
            transform: `translate3d(${planner.ghost.left}px, ${planner.ghost.top}px, 0)`,
          }}
        >
          <CategoryIcon category={ghostTask.category} />
          <span>{ghostTask.title}</span>
        </div>
      )}
      <NoticeBar tide={tide} styles={styles} />
      <TaskForm
        tide={tide}
        target={form}
        onClose={() => setForm(null)}
        styles={styles}
        rootClass={rootClass}
        waiting="Keep it on the bank"
        categoryIcon={(category) => <CategoryIcon category={category} />}
        length={(minutes, onChange, labelId) => (
          <Slider.Root
            min={15}
            max={180}
            step={15}
            value={minutes}
            onValueChange={(value) => onChange(value)}
            aria-labelledby={labelId}
          >
            <Slider.Control className={styles["sliderControl"]}>
              <Slider.Track className={styles["sliderTrack"]}>
                <Slider.Indicator className={styles["sliderFill"]} />
                <Slider.Thumb
                  className={styles["sliderThumb"]}
                  aria-labelledby={labelId}
                  getAriaValueText={(_, value) => lengthText(value)}
                />
              </Slider.Track>
            </Slider.Control>
          </Slider.Root>
        )}
      />
    </div>
  )
}

function River({
  tide,
  planner,
  surface,
  scroller,
}: {
  readonly tide: Tide
  readonly planner: Planner
  readonly surface: RefObject<HTMLDivElement | null>
  readonly scroller: RefObject<HTMLDivElement | null>
}) {
  const slot = useRef<HTMLDivElement>(null)
  const { preview, placing } = planner
  const previewTask = tide.tasks.find((task) => task.id === preview?.id)
  const scheduled = byStart(tide.tasks.filter(isScheduled))
  const { now } = tide

  const drift = (left: number) =>
    scroller.current?.scrollBy({ left, behavior: prefersStill() ? "instant" : "smooth" })
  const toNow = (behavior: ScrollBehavior) => {
    const view = scroller.current
    if (view === null) return
    const at = ((now - DAY_START) / DAY_MINUTES) * view.scrollWidth
    view.scrollTo({ left: at - view.clientWidth * 0.38, behavior })
  }
  const step = () => (scroller.current?.clientWidth ?? 600) * 0.6

  const opened = useRef(false)
  useLayoutEffect(() => {
    if (opened.current) return
    opened.current = true
    toNow("instant")
  })

  const placingStart = placing?.start
  useEffect(() => {
    if (placingStart !== undefined)
      slot.current?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        behavior: prefersStill() ? "instant" : "smooth",
      })
  }, [placingStart])

  return (
    <section className={styles["river"]} aria-labelledby="river-day">
      <div className={styles["riverHead"]}>
        <h2 id="river-day">Today on the water</h2>
        <div className={styles["riverButtons"]}>
          <button type="button" onClick={() => drift(-step())}>
            <IconChevronLeft size={18} stroke={1.8} aria-hidden="true" />
            Earlier
          </button>
          <button type="button" onClick={() => toNow(prefersStill() ? "instant" : "smooth")}>
            Now
          </button>
          <button type="button" onClick={() => drift(step())}>
            Later
            <IconChevronRight size={18} stroke={1.8} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div ref={scroller} className={styles["band"]}>
        <div
          ref={surface}
          className={styles["surface"]}
          onPointerUp={(event) => {
            if (placing === null) return
            const box = event.currentTarget.getBoundingClientRect()
            planner.pointAt(DAY_START + ((event.clientX - box.left) / box.width) * DAY_MINUTES)
          }}
        >
          <div aria-hidden="true">
            {HOURS.slice(0, -1).map((hour) => (
              <span key={hour} className={styles["hour"]} style={{ left: share(hour * 60) }}>
                {hour}:00
              </span>
            ))}
            <span className={cx(styles["wave"], styles["waveBack"])} />
            <span className={cx(styles["wave"], styles["waveTop"])} />
            <span className={styles["water"]}>
              {scheduled
                .filter((task) => task.focused > 0)
                .map((task) => (
                  <span
                    key={task.id}
                    className={styles["deep"]}
                    style={{ left: share(task.start), width: width(task.focused / 60) }}
                  />
                ))}
            </span>
            <span
              className={cx(styles["now"], tide.timer?.running === true && styles["isRunning"])}
              style={{ left: share(now) }}
            >
              <span>{clockTime(now)}</span>
            </span>
          </div>
          <ol className={styles["blocks"]} aria-label="Scheduled tasks">
            {scheduled.map((task) => (
              <li
                key={task.id}
                data-landing={task.id}
                style={
                  {
                    left: share(task.start),
                    width: width(task.minutes),
                    "--filled": progressOf(task),
                  } as CSSProperties
                }
              >
                <button
                  type="button"
                  className={cx(
                    styles["block"],
                    task.done && styles["isDone"],
                    task.minutes < 30 && styles["isShort"],
                    tide.timer?.taskId === task.id && styles["isActive"],
                    preview?.id === task.id && styles["isMoving"],
                  )}
                  data-category={task.category}
                  data-task-button={task.id}
                  aria-pressed={tide.selected?.id === task.id}
                  onPointerDown={(event) => planner.grab(event, task, "timeline")}
                  onClick={() => placing === null && tide.select(task.id)}
                >
                  <span className={styles["blockWater"]} aria-hidden="true" />
                  <span className={styles["blockIcon"]}>
                    {task.done ? (
                      <IconCircleCheckFilled size={18} aria-hidden="true" />
                    ) : (
                      <CategoryIcon category={task.category} />
                    )}
                    <span className={styles["blockTime"]}>
                      {task.minutes < 45
                        ? clockTime(task.start)
                        : spanText(task.start, task.minutes)}
                    </span>
                  </span>
                  <span className={styles["blockName"]}>{task.title}</span>
                  <span className="sr-only">
                    {categoryName(task.category)}
                    {task.done && ", done"}
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {preview !== null && preview.start !== null && previewTask !== undefined && (
            <div
              className={styles["slot"]}
              aria-hidden="true"
              style={{ left: share(preview.start), width: width(previewTask.minutes) }}
            >
              <span>{clockTime(preview.start)}</span>
            </div>
          )}
          {/* The outline glides, so the view follows this instead: it is there at once. */}
          {placing !== null && placing.start !== null && (
            <div
              ref={slot}
              className={styles["anchor"]}
              aria-hidden="true"
              style={{ left: share(placing.start), width: width(placing.task.minutes) }}
            />
          )}
          <span className={cx(styles["wave"], styles["waveFront"])} aria-hidden="true" />
        </div>
      </div>
    </section>
  )
}

function Actions({
  tide,
  planner,
  edit,
}: {
  readonly tide: Tide
  readonly planner: Planner
  readonly edit: (task: Task) => void
}) {
  const task = tide.selected
  if (task === null)
    return (
      <p className={cx(styles["quiet"], styles["dockHint"])}>
        Select a task on the water or on the bank to see what you can do with it.
      </p>
    )
  const control = focusControl(tide, task)
  const actions: ReadonlyArray<{ name: string; icon: ReactNode; act: () => void } | null> = [
    {
      name: task.done ? "Reopen" : "Done",
      icon: <IconCircleCheck size={20} stroke={1.6} aria-hidden="true" />,
      act: () => tide.toggleDone(task.id),
    },
    task.done
      ? null
      : {
          name: control.label,
          icon: control.running ? (
            <IconPlayerPause size={20} stroke={1.6} aria-hidden="true" />
          ) : (
            <IconPlayerPlay size={20} stroke={1.6} aria-hidden="true" />
          ),
          act: control.press,
        },
    {
      name: task.start === null ? "Set a time" : "Move",
      icon: <IconArrowsHorizontal size={20} stroke={1.6} aria-hidden="true" />,
      act: () => planner.place(task),
    },
    task.start === null
      ? null
      : {
          name: "To the bank",
          icon: <IconArrowBackUp size={20} stroke={1.6} aria-hidden="true" />,
          act: () => tide.unschedule(task.id),
        },
    {
      name: "Edit",
      icon: <IconPencil size={20} stroke={1.6} aria-hidden="true" />,
      act: () => edit(task),
    },
    {
      name: "Remove",
      icon: <IconTrash size={20} stroke={1.6} aria-hidden="true" />,
      act: () => tide.remove(task.id),
    },
  ]
  return (
    <div className={styles["actions"]}>
      <p>
        <strong>{task.title}</strong>{" "}
        <span>
          {task.start === null
            ? `${lengthText(task.minutes)}, on the bank`
            : spanText(task.start, task.minutes)}
        </span>
      </p>
      <Toolbar.Root className={styles["toolbar"]} aria-label={`Actions for ${task.title}`}>
        {actions.map(
          (action, index) =>
            action !== null && (
              <Toolbar.Button key={index} className={styles["action"]} onClick={action.act}>
                {action.icon}
                {action.name}
              </Toolbar.Button>
            ),
        )}
      </Toolbar.Root>
    </div>
  )
}

function FocusCard({ tide }: { readonly tide: Tide }) {
  const task = tide.focusTask
  const control = focusControl(tide, task)
  const progress = task === null ? 0 : progressOf(task)
  return (
    <section className={styles["card"]} aria-labelledby="river-focus">
      <h2 id="river-focus">{task === null ? "Focus" : task.title}</h2>
      <p className={styles["quiet"]}>
        {task === null
          ? "Select a task to fill its time."
          : task.start === null
            ? `${lengthText(task.minutes)}, takes the next free time when you start`
            : `${spanText(task.start, task.minutes)}, ${lengthText(task.focused / 60)} focused of ${lengthText(task.minutes)}`}
      </p>
      <div className={cx(styles["basin"], control.running && styles["isRunning"])}>
        <span className={styles["basinClip"]} aria-hidden="true">
          <span
            className={styles["basinWater"]}
            style={{ transform: `translateX(${(progress - 1) * 100}%)` }}
          />
        </span>
        <p role="timer" className={styles["numerals"]}>
          {task === null ? "00:00" : countdown(secondsLeft(task))}
        </p>
      </div>
      <div className={styles["controls"]}>
        <button
          type="button"
          className={styles["primary"]}
          aria-disabled={task === null}
          onClick={control.press}
        >
          {control.running ? (
            <IconPlayerPause size={20} stroke={1.8} aria-hidden="true" />
          ) : (
            <IconPlayerPlay size={20} stroke={1.8} aria-hidden="true" />
          )}
          {control.label}
        </button>
        <button
          type="button"
          className={styles["pill"]}
          aria-disabled={!control.active}
          onClick={() => control.active && tide.stop()}
        >
          Stop
        </button>
        <FastClock tide={tide} styles={styles} />
      </div>
    </section>
  )
}

const CHART = { width: 700, height: 220 }

/** A smooth line through the days that never rises above or dips below its points. */
const swell = (values: ReadonlyArray<number>, most: number) => {
  const step = CHART.width / values.length
  const points = values.map((value, index) => ({
    x: step * (index + 0.5),
    y: CHART.height - (value / most) * (CHART.height - 16),
  }))
  const first = points[0]
  if (first === undefined) return ""
  let path = `M0 ${first.y} H${first.x}`
  for (const [index, point] of points.entries()) {
    const before = points[index - 1]
    if (before === undefined) continue
    const middle = (before.x + point.x) / 2
    path += ` C${middle} ${before.y} ${middle} ${point.y} ${point.x} ${point.y}`
  }
  return `${path} H${CHART.width}`
}

const hoursMinutes = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(Math.floor(minutes % 60)).padStart(2, "0")}`

function WeekSheet({ tide, rootClass }: { readonly tide: Tide; readonly rootClass: string }) {
  const days = weekOf(tide.tasks).map((day) => ({ ...day, ...summarize(day.tasks) }))
  const all = summarize(days.flatMap((day) => day.tasks))
  const most = Math.max(...days.map((day) => day.planned), 60)
  const best = days.reduce((top, day) => (day.focused > top.focused ? day : top))
  const focusPath = swell(
    days.map((day) => day.focused),
    most,
  )
  const planPath = swell(
    days.map((day) => day.planned),
    most,
  )
  return (
    <Dialog.Root>
      <Dialog.Trigger className={styles["pill"]}>
        <IconChartAreaLine size={18} stroke={1.8} aria-hidden="true" />
        Week in review
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className={cx(rootClass, styles["backdrop"])} />
        <Dialog.Popup className={cx(rootClass, styles["sheet"])}>
          <div className={styles["sheetHead"]}>
            <Dialog.Title className={styles["sheetTitle"]}>{WEEK_LABEL}</Dialog.Title>
            <Dialog.Close className={styles["pill"]}>
              <IconX size={18} stroke={1.8} aria-hidden="true" />
              Close
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles["lead"]}>
            You focused for {lengthText(all.focused)} of the {lengthText(all.planned)} you planned,
            and finished {all.done} of {all.total} tasks. {best.weekday} was the high water, with{" "}
            {lengthText(best.focused)}.
          </Dialog.Description>
          <div className={styles["chart"]}>
            <svg
              viewBox={`0 0 ${CHART.width} ${CHART.height}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="river-swell" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor="#5fbfa5" />
                  <stop offset="1" stopColor="#c4eadd" />
                </linearGradient>
              </defs>
              <path
                className={styles["chartArea"]}
                d={`${focusPath} V${CHART.height} H0 Z`}
                fill="url(#river-swell)"
              />
              <path
                className={styles["chartArea"]}
                d={focusPath}
                fill="none"
                stroke="#0e4f4a"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={planPath}
                fill="none"
                stroke="#0e4f4a"
                strokeWidth="1.5"
                strokeDasharray="2 6"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </div>
          <table className={styles["days"]}>
            <caption className="sr-only">Hours and minutes for each day, {WEEK_LABEL}</caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">Figure</span>
                </th>
                {days.map((day) => (
                  <th key={day.id} scope="col" abbr={day.weekday}>
                    {day.weekday.slice(0, 3)}
                    <span>{day.date}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">
                  <span className={styles["rowName"]}>
                    <span className={styles["keyFocused"]} aria-hidden="true" />
                    Focused
                  </span>
                </th>
                {days.map((day) => (
                  <td key={day.id}>
                    <strong>{hoursMinutes(day.focused)}</strong>
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">
                  <span className={styles["rowName"]}>
                    <span className={styles["keyPlanned"]} aria-hidden="true" />
                    Planned
                  </span>
                </th>
                {days.map((day) => (
                  <td key={day.id}>{hoursMinutes(day.planned)}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">
                  <span className={styles["rowName"]}>
                    <IconCircleCheck size={16} stroke={1.8} aria-hidden="true" />
                    Done
                  </span>
                </th>
                {days.map((day) => (
                  <td key={day.id}>
                    {day.done}/{day.total}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <h3 className={styles["sheetSub"]}>Where the time went</h3>
          <ul className={styles["went"]}>
            {focusByCategory(days.flatMap((day) => day.tasks)).map((category) => (
              <li key={category.id} data-category={category.id}>
                <CategoryIcon category={category.id} />
                {category.name}
                <strong>{lengthText(category.minutes)}</strong>
              </li>
            ))}
          </ul>
          <p className={cx(styles["quiet"], styles["sheetFoot"])}>
            <IconRipple size={18} stroke={1.6} aria-hidden="true" />
            Friday is still coming in: it counts what you have done so far today.
          </p>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
