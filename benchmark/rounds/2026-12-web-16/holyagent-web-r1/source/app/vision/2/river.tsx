"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconRipple,
  IconX,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { type ComponentProps, type CSSProperties, useEffect, useRef } from "react"

import {
  CATEGORY_ICON,
  FocusControls,
  focusTaskOf,
  type TaskAction,
  taskActions,
} from "../../tide/actions"
import { useClock } from "../../tide/clock"
import {
  type CategoryId,
  DAY_END,
  DAY_START,
  HOURS,
  pastWeek,
  type PlacedTask,
  type Task,
  weekTotals,
} from "../../tide/data"
import { motionIsReduced, useDrag, usePlacement } from "../../tide/placement"
import { type Planner, usePlanner } from "../../tide/planner"
import {
  agenda,
  clockSpan,
  clockTime,
  dayTotals,
  isPlaced,
  length,
  progress,
  timeLeft,
} from "../../tide/time"
import { PlaceBar, Spoken, Stage, TaskDialog, useEditor, withBones } from "../../tide/ui"

import styles from "./river.module.css"

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2",
  weight: "100 900",
  variable: "--font-river-serif",
})
const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-river-sans",
})

const looks = withBones(styles)
const theme = `${looks["theme"]} ${serif.variable} ${sans.variable}`

/** A width on the river: `--hour` is how wide an hour is. */
const wide = (minutes: number) => `calc(var(--hour) * ${minutes / 60})`
const x = (minutes: number) => wide(minutes - DAY_START)
const LAST_HOUR = DAY_END / 60

const mark = (category: CategoryId) => {
  const Icon = CATEGORY_ICON[category]
  return (
    <span className={styles["mark"]} data-category={category} aria-hidden="true">
      <Icon size={16} />
    </span>
  )
}

export function River() {
  return (
    <Stage theme={theme} looks={looks}>
      {() => <Day />}
    </Stage>
  )
}

function Day() {
  const clock = useClock()
  const planner = usePlanner(clock)
  const placement = usePlacement(planner, clock.now)
  const editor = useEditor()
  const scroller = useRef<HTMLDivElement>(null)
  const water = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)
  const { placing } = placement

  const drag = useDrag(planner, placement, {
    anchor: "middle",
    reach: 30,
    scroller,
    list: shelf,
    settle: { duration: 460, easing: "cubic-bezier(0.22, 0.7, 0.25, 1)" },
    minuteAt: (point) => {
      const view = scroller.current?.getBoundingClientRect()
      const river = water.current?.getBoundingClientRect()
      if (view === undefined || river === undefined) return null
      if (point.y < view.top || point.y > view.bottom) return null
      if (point.x < view.left || point.x > view.right) return null
      return DAY_START + ((point.x - river.left) / river.width) * (DAY_END - DAY_START)
    },
  })

  const toNow = (behavior: ScrollBehavior) => {
    const share = (clock.now - DAY_START) / (DAY_END - DAY_START)
    scroller.current?.scrollTo({
      left: (water.current?.clientWidth ?? 0) * share - scroller.current.clientWidth * 0.36,
      behavior: motionIsReduced() ? "auto" : behavior,
    })
  }
  const move = (way: 1 | -1) =>
    scroller.current?.scrollBy({
      left: way * scroller.current.clientWidth * 0.6,
      behavior: motionIsReduced() ? "auto" : "smooth",
    })
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    toNow("instant")
  })

  const { selected } = planner
  const totals = dayTotals(planner.tasks)
  const share = totals.planned === 0 ? 0 : Math.min(1, totals.focused / totals.planned)
  const placed = agenda(planner.tasks)
  const waiting = planner.tasks.filter((task) => !isPlaced(task))

  // Short tasks carry their name on a tag; neighbours take turns above and below the block.
  const short = placed.filter((task) => task.minutes <= 30)
  const tagOf = (task: PlacedTask) => {
    const turn = short.indexOf(task)
    return turn === -1 ? undefined : turn % 2 === 0 ? "above" : "below"
  }

  return (
    <div className={`${theme} ${styles["page"]}`}>
      <header className={styles["header"]}>
        <h1 className={styles["date"]}>
          {clock.today.toLocaleDateString("en-GB", { weekday: "long" })}
          <span>{clock.today.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}</span>
        </h1>
        <div className={styles["tools"]}>
          <WeekSheet today={clock.today} />
          <Button className={looks["button"]} onClick={editor.add}>
            <IconPlus size={18} aria-hidden="true" />
            Add task
          </Button>
        </div>
        <div className={styles["plan"]}>
          <div className={styles["planLine"]} aria-hidden="true">
            <span style={{ transform: `scaleX(${share})` }} />
          </div>
          <p>
            {length(totals.focused)} of {length(totals.planned)} focused, {totals.done} of{" "}
            {totals.tasks} tasks done
          </p>
        </div>
      </header>

      <main className={styles["main"]}>
        <section className={styles["river"]} aria-labelledby="river-title">
          <div className={styles["riverHead"]}>
            <h2 id="river-title">On the water</h2>
            {clock.example ? <p>It is night, so this day shows {clockTime(clock.now)}</p> : null}
            <div className={styles["flow"]}>
              <Button className={looks["button"]} onClick={() => move(-1)}>
                <IconArrowLeft size={18} aria-hidden="true" />
                Earlier
              </Button>
              <Button className={looks["button"]} onClick={() => toNow("smooth")}>
                Now
              </Button>
              <Button className={looks["button"]} onClick={() => move(1)}>
                Later
                <IconArrowRight size={18} aria-hidden="true" />
              </Button>
            </div>
          </div>
          <div className={styles["band"]}>
            <div className={styles["waves"]} aria-hidden="true">
              <span />
              <span />
            </div>
            <div className={styles["scroller"]} ref={scroller}>
              <div className={styles["water"]} ref={water} style={{ width: wide(18 * 60) }}>
                <div aria-hidden="true">
                  {placed.map((task) => (
                    <span
                      key={task.id}
                      className={styles["deep"]}
                      style={
                        {
                          left: x(task.start),
                          width: wide(task.minutes),
                          "--share": progress(task),
                        } as CSSProperties
                      }
                    />
                  ))}
                  {[...HOURS, LAST_HOUR].map((hour) => (
                    <span key={hour} className={styles["hour"]} style={{ left: x(hour * 60) }}>
                      {hour}:00
                    </span>
                  ))}
                  <span className={styles["now"]} style={{ left: x(clock.now) }}>
                    <span>{clockTime(clock.now)}</span>
                  </span>
                </div>
                <ol className={styles["blocks"]} aria-label="Scheduled tasks">
                  {placed.map((task) => (
                    <Block
                      key={task.id}
                      task={task}
                      tag={tagOf(task)}
                      selected={selected?.id === task.id}
                      running={planner.running && planner.timed?.id === task.id}
                      lifted={drag.dragged?.task.id === task.id || placing?.task.id === task.id}
                      onSelect={() => planner.select(task.id)}
                      onPointerDown={(event) => drag.begin(event, task)}
                    />
                  ))}
                </ol>
                {placing === undefined ? null : (
                  <div
                    className={styles["slot"]}
                    data-clash={placing.clash === undefined ? undefined : ""}
                    style={{
                      width: wide(placing.task.minutes),
                      transform: `translateX(${x(placing.start)})`,
                    }}
                    {...placement.sliderProps}
                  >
                    <span>{placing.clash === undefined ? clockTime(placing.start) : "Taken"}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className={styles["row"]}>
            {placing?.via === "keyboard" ? (
              <PlaceBar placement={placement} looks={looks} />
            ) : (
              <ActionRow
                task={selected}
                actions={
                  selected === undefined
                    ? []
                    : taskActions(selected, planner, placement, editor, {
                        place: "Put on the water",
                        wait: "To the shelf",
                      })
                }
              />
            )}
          </div>
        </section>

        <div className={styles["shore"]}>
          <section
            className={styles["shelf"]}
            ref={shelf}
            aria-labelledby="shelf-title"
            data-over={
              drag.dragged !== undefined && drag.dragged.task.start !== null ? "" : undefined
            }
          >
            <h2 id="shelf-title" tabIndex={-1} data-list="">
              Waiting on the shelf
            </h2>
            {waiting.length === 0 ? (
              <p>The shelf is empty. Add a task, or drag one back from the water.</p>
            ) : (
              <ul className={styles["chips"]} data-list="">
                {waiting.map((task) => (
                  <li key={task.id} data-slot-of={task.id}>
                    <Button
                      className={styles["chip"]}
                      data-task={task.id}
                      aria-pressed={selected?.id === task.id}
                      data-done={task.done ? "" : undefined}
                      data-lifted={drag.dragged?.task.id === task.id ? "" : undefined}
                      onClick={() => planner.select(task.id)}
                      onPointerDown={(event) => drag.begin(event, task)}
                    >
                      {mark(task.category)}
                      <span>{task.title}</span>
                      <span className={styles["chipLength"]}>
                        {task.done ? "done" : length(task.minutes)}
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <FocusCard planner={planner} />
        </div>
      </main>

      {drag.dragged === undefined ? null : (
        <div className={styles["ghost"]} ref={drag.ghostRef} aria-hidden="true">
          {mark(drag.dragged.task.category)}
          <span>{drag.dragged.task.title}</span>
          <span className={styles["chipLength"]}>{length(drag.dragged.task.minutes)}</span>
        </div>
      )}
      {planner.timed === undefined ? null : (
        <section className={styles["running"]} aria-label="Running focus">
          <p>
            <span>{planner.timed.title}</span>
            <strong>{timeLeft(planner.timed).text}</strong>
          </p>
          <Button
            className={looks["button"]}
            onClick={() =>
              planner.running ? planner.pause() : planner.start(planner.timed?.id ?? "")
            }
          >
            {planner.running ? (
              <IconPlayerPause size={18} aria-hidden="true" />
            ) : (
              <IconPlayerPlay size={18} aria-hidden="true" />
            )}
            {planner.running ? "Pause" : "Resume"}
          </Button>
        </section>
      )}
      <Spoken>{planner.spoken}</Spoken>
      <TaskDialog
        editor={editor}
        planner={planner}
        theme={theme}
        looks={looks}
        mark={mark}
        waiting="On the shelf"
      />
    </div>
  )
}

function Block({
  task,
  tag,
  selected,
  running,
  lifted,
  onSelect,
  onPointerDown,
}: {
  readonly task: PlacedTask
  readonly tag: string | undefined
  readonly selected: boolean
  readonly running: boolean
  readonly lifted: boolean
  readonly onSelect: () => void
  readonly onPointerDown: ComponentProps<"button">["onPointerDown"]
}) {
  return (
    <li
      className={styles["place"]}
      data-slot-of={task.id}
      style={{ left: x(task.start), width: wide(task.minutes) }}
    >
      <Button
        className={styles["block"]}
        data-task={task.id}
        data-category={task.category}
        data-tag={tag}
        data-narrow={task.minutes === 45 ? "" : undefined}
        data-done={task.done ? "" : undefined}
        data-running={running ? "" : undefined}
        data-lifted={lifted ? "" : undefined}
        aria-pressed={selected}
        onClick={onSelect}
        onPointerDown={onPointerDown}
      >
        {task.done ? (
          <span className={styles["mark"]} data-category={task.category}>
            <IconCheck size={16} aria-label="Done, " />
          </span>
        ) : (
          mark(task.category)
        )}
        <span className={styles["blockTitle"]}>{task.title}</span>
        <span className={styles["blockTime"]}>
          {clockTime(task.start)}
          <span>–{clockTime(task.start + task.minutes)}</span>
        </span>
      </Button>
    </li>
  )
}

function ActionRow({
  task,
  actions,
}: {
  readonly task: Task | undefined
  readonly actions: ReadonlyArray<TaskAction>
}) {
  if (task === undefined)
    return <p className={styles["rowHint"]}>Choose a block or a chip to do something with it.</p>
  return (
    <fieldset className={styles["actions"]} aria-label={`Actions for ${task.title}`}>
      <p>
        <strong>{task.title}</strong>
        <span>{task.start === null ? "On the shelf" : clockSpan(task.start, task.minutes)}</span>
      </p>
      <div>
        {actions.map(({ key, label, Icon, run }) => (
          <Button key={key} className={looks["button"]} data-action={key} onClick={run}>
            <Icon size={18} aria-hidden="true" />
            {label}
          </Button>
        ))}
      </div>
    </fieldset>
  )
}

function FocusCard({ planner }: { readonly planner: Planner }) {
  const task = focusTaskOf(planner)
  const running = planner.running && planner.timed?.id === task?.id
  return (
    <section
      className={styles["focus"]}
      aria-labelledby="focus-title"
      data-running={running ? "" : undefined}
    >
      {task === undefined ? (
        <>
          <h2 id="focus-title">Focus</h2>
          <p>Choose a task on the water or on the shelf, and its time shows here.</p>
        </>
      ) : (
        <>
          <div className={styles["focusHead"]}>
            <h2 id="focus-title">
              <span className="spoken">Focus on </span>
              {task.title}
            </h2>
            <p>
              {task.start === null ? "On the shelf" : clockSpan(task.start, task.minutes)},{" "}
              {length(task.minutes)}
            </p>
          </div>
          <p className={styles["timer"]}>
            {timeLeft(task).text}
            <span>{timeLeft(task).over ? "over the plan" : running ? "left" : "to go"}</span>
          </p>
          <FocusControls planner={planner} task={task} looks={looks} />
          <div className={styles["trough"]} aria-hidden="true">
            <span
              className={styles["fill"]}
              style={{ transform: `translateX(${(progress(task) - 1) * 100}%)` }}
            >
              <span className={styles["fillEdge"]} />
            </span>
          </div>
          <p className={styles["troughText"]}>
            <span>{length(task.focused / 60)} in</span>
            <span>{length(task.minutes)}</span>
          </p>
        </>
      )}
    </section>
  )
}

const CHART = { width: 700, height: 200 } as const

/** A smooth line through one value for each day, level at both ends. */
const swell = (values: ReadonlyArray<number>, most: number) => {
  const step = CHART.width / values.length
  const points = [
    { x: 0, y: values[0] ?? 0 },
    ...values.map((value, index) => ({ x: step * (index + 0.5), y: value })),
    { x: CHART.width, y: values.at(-1) ?? 0 },
  ].map((point) => ({ x: point.x, y: CHART.height * (1 - point.y / most) }))
  return points
    .map((point, index) => {
      const last = points[index - 1]
      if (last === undefined) return `M${point.x},${point.y}`
      const middle = (last.x + point.x) / 2
      return `C${middle},${last.y} ${middle},${point.y} ${point.x},${point.y}`
    })
    .join(" ")
}

function WeekSheet({ today }: { readonly today: Date }) {
  const week = pastWeek(today)
  const totals = weekTotals(week)
  const most = Math.max(...week.map((day) => day.planned)) * 1.12
  const focused = swell(
    week.map((day) => day.focused),
    most,
  )
  const planned = swell(
    week.map((day) => day.planned),
    most,
  )
  const best = week.toSorted((a, b) => b.focused - a.focused)[0]
  return (
    <Dialog.Root>
      <Dialog.Trigger className={looks["button"]}>
        <IconRipple size={18} aria-hidden="true" />
        Past week
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${theme} ${looks["backdrop"]}`} />
        <Dialog.Popup className={`${theme} ${styles["sheet"]}`}>
          <div className={styles["sheetHead"]}>
            <Dialog.Title className={styles["sheetTitle"]}>The past week</Dialog.Title>
            <Dialog.Close className={looks["iconButton"]} aria-label="Close">
              <IconX size={20} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles["sheetText"]}>
            You focused for {length(totals.focused)} of the {length(totals.planned)} you planned,
            and finished {totals.done} of {totals.tasks} tasks. {best?.weekday} was the fullest day.
          </Dialog.Description>
          <figure className={styles["chart"]} aria-label="Focused and planned time for each day">
            <div className={styles["chartArea"]}>
              <svg
                viewBox={`0 0 ${CHART.width} ${CHART.height}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path className={styles["area"]} d={`${focused} V${CHART.height} H0 Z`} />
                <path className={styles["crest"]} d={focused} />
                <path className={styles["planned"]} d={planned} />
              </svg>
              {week.map((day, index) => (
                <span
                  key={day.key}
                  className={styles["point"]}
                  aria-hidden="true"
                  style={{
                    left: `${((index + 0.5) / week.length) * 100}%`,
                    bottom: `${(day.focused / most) * 100}%`,
                  }}
                />
              ))}
            </div>
            <figcaption>
              <span data-kind="focused">Focused</span>
              <span data-kind="planned">Planned</span>
            </figcaption>
          </figure>
          <table className={styles["days"]}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {week.map((day) => (
                <tr key={day.key}>
                  <th scope="row">
                    <span>{day.short}</span>
                    <span>{day.date}</span>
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
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
