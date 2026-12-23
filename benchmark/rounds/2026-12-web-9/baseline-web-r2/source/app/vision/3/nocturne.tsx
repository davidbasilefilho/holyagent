"use client"

import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconArmchair,
  IconBulb,
  IconCheck,
  IconLeaf,
  IconMessageCircle,
  IconMoon,
  IconPaperclip,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
} from "@tabler/icons-react"
import { type CSSProperties, useRef, useState } from "react"

import {
  Digits,
  FastClock,
  type FormTarget,
  NoticeBar,
  PlacingBar,
  TaskForm,
} from "../../lib/parts"
import {
  byStart,
  type CategoryId,
  categoryName,
  clockTime,
  countdown,
  cx,
  HOURS,
  isScheduled,
  LENGTHS,
  lengthText,
  progressOf,
  type ScheduledTask,
  secondsLeft,
  spanText,
  summarize,
  type Task,
  TODAY,
  WEEK_LABEL,
  weekOf,
} from "../../lib/tide"
import { type Planner, prefersStill, usePlanner } from "../../lib/use-planner"
import { focusControl, type Tide, useTide } from "../../lib/use-tide"
import { angleOf, arc, BAND, minutesAt, polar, RADIUS, taskArc, turnFor } from "./ring"

import styles from "./nocturne.module.css"

const ICONS = {
  deep: IconBulb,
  admin: IconPaperclip,
  people: IconMessageCircle,
  health: IconLeaf,
  home: IconArmchair,
} as const

function CategoryIcon({
  category,
  size = 18,
}: {
  readonly category: CategoryId
  readonly size?: number
}) {
  const Icon = ICONS[category]
  return (
    <Icon
      size={size}
      stroke={1.7}
      aria-hidden="true"
      className={styles["tone"]}
      data-category={category}
    />
  )
}

export function Nocturne({ fonts }: { readonly fonts: string }) {
  const tide = useTide()
  const [form, setForm] = useState<FormTarget>(null)
  const list = useRef<HTMLElement>(null)
  const dial = useRef<SVGSVGElement>(null)
  const rootClass = cx(fonts, styles["tokens"])

  // The ring turns so that the selected task sits at the top, by the shorter way round.
  const middle =
    tide.selected === null || tide.selected.start === null
      ? null
      : tide.selected.start + tide.selected.minutes / 2
  const [turn, setTurn] = useState(() => (middle === null ? 0 : turnFor(middle, -90)))
  const [turnedTo, setTurnedTo] = useState(middle)
  if (middle !== null && middle !== turnedTo) {
    setTurnedTo(middle)
    setTurn(turnFor(middle, turn))
  }

  const pointed = (x: number, y: number) => {
    if (dial.current === null) return null
    const box = dial.current.getBoundingClientRect()
    const dx = x - (box.left + box.width / 2)
    const dy = y - (box.top + box.height / 2)
    const away = Math.hypot(dx, dy) / (box.width / 2)
    if (away < 0.3 || away > 1.12) return null
    return minutesAt((Math.atan2(dx, -dy) * 180) / Math.PI - turn)
  }

  const planner = usePlanner(tide, {
    list,
    strict: true,
    grabOffset: (event, task) => {
      const minutes = pointed(event.clientX, event.clientY)
      return minutes === null || task.start === null ? 0 : minutes - task.start
    },
    locate: ({ x, y, from, grabbed }, task) => {
      const minutes = pointed(x, y)
      return minutes === null ? null : minutes - (from === "list" ? task.minutes / 2 : grabbed)
    },
    onBegin: (_, mode) => {
      if (mode === "keys")
        dial.current?.scrollIntoView({
          block: "nearest",
          behavior: prefersStill() ? "instant" : "smooth",
        })
    },
  })

  const waiting = tide.tasks.filter((task) => task.start === null)
  const agenda = byStart(tide.tasks.filter(isScheduled))
  const { ghost } = planner
  const ghostTask = ghost?.from === "list" ? tide.tasks.find((task) => task.id === ghost.id) : null

  return (
    <Tabs.Root
      defaultValue="day"
      className={cx(rootClass, styles["root"])}
      style={{ "--tick": tide.tickLength } as CSSProperties}
    >
      <header className={styles["head"]}>
        <h1>
          {TODAY.weekday} {TODAY.date} {TODAY.month}
        </h1>
        <Tabs.List className={styles["views"]} aria-label="View">
          <Tabs.Tab value="day" className={styles["view"]}>
            Day
          </Tabs.Tab>
          <Tabs.Tab value="week" className={styles["view"]}>
            Week
          </Tabs.Tab>
          <Tabs.Indicator className={styles["viewMark"]} />
        </Tabs.List>
        <button type="button" className={styles["soft"]} onClick={() => setForm({ task: null })}>
          <IconPlus size={18} stroke={1.8} aria-hidden="true" />
          Add task
        </button>
      </header>
      <main className={styles["main"]}>
        <Tabs.Panel value="day" className={styles["day"]}>
          <section ref={list} className={styles["waiting"]} aria-labelledby="night-waiting">
            <h2 id="night-waiting">Unscheduled</h2>
            <p className={styles["quiet"]}>
              {waiting.length === 0
                ? "Every task has its hour. Drag an arc here to free it."
                : "Drag a task onto the ring, or choose Set hour."}
            </p>
            <ul>
              {waiting.map((task) => (
                <li
                  key={task.id}
                  className={cx(planner.preview?.id === task.id && styles["isMoving"])}
                >
                  <button
                    type="button"
                    className={cx(styles["item"], task.done && styles["isDone"])}
                    data-task-button={task.id}
                    aria-pressed={tide.selected?.id === task.id}
                    onPointerDown={(event) => planner.grab(event, task, "list")}
                    onClick={() => tide.select(task.id)}
                  >
                    <CategoryIcon category={task.category} />
                    <span className={styles["itemName"]}>{task.title}</span>
                    <span className={styles["itemMeta"]}>
                      {lengthText(task.minutes)}, {categoryName(task.category)}
                      {task.done && ", done"}
                    </span>
                  </button>
                  {!task.done && (
                    <button
                      type="button"
                      className={styles["small"]}
                      aria-label={`Set hour for ${task.title}`}
                      onClick={() => planner.place(task)}
                    >
                      Set hour
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className={styles["centre"]} aria-label="Day ring">
            <Dial
              tide={tide}
              planner={planner}
              dial={dial}
              turn={turn}
              tasks={agenda}
              pointed={pointed}
            />
            <div className={styles["below"]}>
              {planner.placing === null ? (
                <FastClock tide={tide} styles={styles} />
              ) : (
                <PlacingBar planner={planner} styles={styles} />
              )}
            </div>
          </section>

          <div className={styles["side"]}>
            <Details tide={tide} planner={planner} edit={(task) => setForm({ task })} />
            <section aria-labelledby="night-agenda">
              <h2 id="night-agenda">Agenda</h2>
              <ol className={styles["agenda"]}>
                {agenda.map((task) => (
                  <li key={task.id}>
                    <button
                      type="button"
                      className={cx(styles["item"], task.done && styles["isDone"])}
                      data-task-button={task.id}
                      aria-pressed={tide.selected?.id === task.id}
                      onClick={() => tide.select(task.id)}
                    >
                      {task.done ? (
                        <IconCheck
                          size={18}
                          stroke={2}
                          aria-hidden="true"
                          className={styles["tone"]}
                          data-category={task.category}
                        />
                      ) : (
                        <CategoryIcon category={task.category} />
                      )}
                      <span className={styles["itemName"]}>{task.title}</span>
                      <span className={styles["itemMeta"]}>
                        {spanText(task.start, task.minutes)}
                        <span className="sr-only">
                          , {categoryName(task.category)}
                          {task.done && ", done"}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </Tabs.Panel>
        <Tabs.Panel value="week" className={styles["week"]}>
          <Week tide={tide} />
        </Tabs.Panel>
      </main>

      {ghost !== null && ghostTask !== null && ghostTask !== undefined && (
        <div
          ref={planner.ghostRef}
          className={styles["ghost"]}
          aria-hidden="true"
          style={{
            width: Math.min(ghost.width, 260),
            transform: `translate3d(${ghost.left}px, ${ghost.top}px, 0)`,
          }}
        >
          <CategoryIcon category={ghostTask.category} />
          {ghostTask.title}
        </div>
      )}
      <NoticeBar tide={tide} styles={styles} />
      <TaskForm
        tide={tide}
        target={form}
        onClose={() => setForm(null)}
        styles={styles}
        rootClass={rootClass}
        waiting="Leave unscheduled"
        categoryIcon={(category) => <CategoryIcon category={category} />}
        length={(minutes, onChange, labelId) => (
          <RadioGroup
            className={styles["lengths"]}
            aria-labelledby={labelId}
            value={minutes}
            onValueChange={(value: number) => onChange(value)}
          >
            {LENGTHS.map((option) => (
              <Radio.Root key={option} value={option} className={styles["length"]}>
                {lengthText(option)}
              </Radio.Root>
            ))}
          </RadioGroup>
        )}
      />
    </Tabs.Root>
  )
}

/** The arcs of a day's tasks: a dim one for the plan, a bright one over it for the focus. */
function Arcs({ tasks, draw }: { readonly tasks: ReadonlyArray<Task>; readonly draw?: boolean }) {
  return tasks.filter(isScheduled).map((task, index) => (
    <g key={task.id} className={styles["tone"]} data-category={task.category}>
      <path
        d={taskArc(task.start, task.minutes)}
        className={cx(styles["plan"], draw === true && styles["draws"])}
        style={{ animationDelay: `${index * 70}ms` }}
        pathLength={1}
        strokeWidth={BAND}
      />
      {task.focused > 0 && (
        <path
          d={taskArc(task.start, task.minutes)}
          className={cx(styles["focused"], draw === true && styles["draws"])}
          style={{
            strokeDasharray: `${progressOf(task)} 2`,
            animationDelay: `${200 + index * 70}ms`,
          }}
          pathLength={1}
          strokeWidth={BAND}
        />
      )}
    </g>
  ))
}

function Dial({
  tide,
  planner,
  dial,
  turn,
  tasks,
  pointed,
}: {
  readonly tide: Tide
  readonly planner: Planner
  readonly dial: React.RefObject<SVGSVGElement | null>
  readonly turn: number
  readonly tasks: ReadonlyArray<ScheduledTask>
  readonly pointed: (x: number, y: number) => number | null
}) {
  const { preview } = planner
  const previewTask = tide.tasks.find((task) => task.id === preview?.id)
  const running = tide.timer?.running === true
  const nowAngle = angleOf(tide.now)
  const placed = summarize(tasks)
  return (
    <div className={styles["dialBox"]}>
      <svg
        ref={dial}
        viewBox="-300 -300 600 600"
        className={styles["dial"]}
        role="img"
        aria-label={`Ring of the day from 06:00 to 24:00 with ${tasks.length} tasks on it, ${lengthText(placed.focused)} focused of ${lengthText(placed.planned)}. It is ${clockTime(tide.now)}. The agenda lists the same tasks.`}
        onPointerUp={(event) => {
          const minutes = pointed(event.clientX, event.clientY)
          if (planner.placing === null || minutes === null) return
          planner.pointAt(minutes - planner.placing.task.minutes / 2)
        }}
      >
        <g className={styles["turning"]} style={{ transform: `rotate(${turn}deg)` }}>
          <path d={arc(RADIUS, 9, 351)} className={styles["track"]} strokeWidth={BAND} />
          {HOURS.map((hour) => {
            const angle = angleOf(hour * 60)
            const inner = polar(RADIUS - BAND / 2, angle)
            const outer = polar(RADIUS + BAND / 2, angle)
            return (
              <g key={hour}>
                <line
                  x1={inner.x}
                  y1={inner.y}
                  x2={outer.x}
                  y2={outer.y}
                  className={styles["hourLine"]}
                />
                <g transform={`rotate(${angle}) translate(0 ${-RADIUS - BAND / 2 - 20})`}>
                  <text
                    className={cx(styles["hourText"], styles["turning"])}
                    style={{ transform: `rotate(${-angle - turn}deg)` }}
                  >
                    {hour}
                  </text>
                </g>
              </g>
            )
          })}
          <g transform={`translate(0 ${-RADIUS})`}>
            <g className={styles["turning"]} style={{ transform: `rotate(${-turn}deg)` }}>
              <IconMoon x={-10} y={-10} size={20} stroke={1.6} className={styles["moon"]} />
            </g>
          </g>

          <Arcs tasks={tasks} draw />
          {tasks.map((task) => {
            const from = angleOf(task.start)
            const to = angleOf(task.start + task.minutes)
            const chosen = tide.selected?.id === task.id
            const Icon = task.done ? IconCheck : ICONS[task.category]
            const size = task.minutes < 30 ? 14 : 20
            return (
              <g
                key={task.id}
                className={cx(
                  styles["tone"],
                  styles["arc"],
                  preview?.id === task.id && styles["isMoving"],
                )}
                data-category={task.category}
                onPointerDown={(event) => planner.grab(event, task, "timeline")}
                onPointerUp={() =>
                  planner.placing === null && planner.ghost === null && tide.select(task.id)
                }
              >
                <title>{`${task.title}, ${spanText(task.start, task.minutes)}`}</title>
                <path d={taskArc(task.start, task.minutes)} className={styles["hit"]} />
                <g transform={`rotate(${(from + to) / 2}) translate(0 ${-RADIUS})`}>
                  <g
                    className={styles["turning"]}
                    style={{ transform: `rotate(${-(from + to) / 2 - turn}deg)` }}
                  >
                    <circle r={size * 0.8} className={styles["iconBack"]} />
                    <Icon x={-size / 2} y={-size / 2} size={size} stroke={1.8} />
                  </g>
                </g>
                {chosen && (
                  <path
                    d={arc(RADIUS - BAND / 2 - 8, from + 0.35, to - 0.35)}
                    className={styles["chosen"]}
                    pathLength={1}
                  />
                )}
              </g>
            )
          })}

          {preview !== null && preview.start !== null && previewTask !== undefined && (
            <path
              d={taskArc(preview.start, previewTask.minutes)}
              className={cx(styles["slot"], preview.blocker !== null && styles["isBlocked"])}
              strokeWidth={BAND + 8}
            />
          )}

          <g className={styles["hand"]} style={{ transform: `rotate(${nowAngle}deg)` }}>
            <line
              y1={-RADIUS + BAND / 2}
              y2={-164}
              className={cx(styles["handArm"], running && styles["isRunning"])}
              pathLength={1}
            />
            <line
              y1={-RADIUS - BAND / 2 - 6}
              y2={-RADIUS + BAND / 2 + 6}
              className={styles["nowTick"]}
            />
          </g>
        </g>
      </svg>
      <Readout tide={tide} planner={planner} />
    </div>
  )
}

/** The middle of the ring: one large figure and one line that says what it means. */
function Readout({ tide, planner }: { readonly tide: Tide; readonly planner: Planner }) {
  const { preview } = planner
  const moving = tide.tasks.find((task) => task.id === preview?.id)
  const task = tide.focusTask
  const control = focusControl(tide, task)

  let figure = clockTime(tide.now)
  let line = "Select a task to focus on it"
  let blocked = false
  if (preview !== null && moving !== undefined) {
    blocked = preview.blocker !== null
    figure = preview.start === null ? "--:--" : clockTime(preview.start)
    line =
      preview.start === null
        ? preview.overList
          ? `${moving.title} goes back to unscheduled`
          : `Bring ${moving.title} to the ring`
        : preview.blocker === null
          ? `${moving.title} would run to ${clockTime(preview.start + moving.minutes)}`
          : `Taken by ${preview.blocker.title}`
  } else if (task !== null) {
    figure = countdown(secondsLeft(task))
    line = control.running
      ? `left on ${task.title}`
      : control.active
        ? `Paused on ${task.title}`
        : task.done
          ? `${task.title} is done`
          : `left for ${task.title}`
  }

  return (
    <div className={styles["readout"]}>
      <p className={styles["clock"]}>{clockTime(tide.now)}</p>
      <p role="timer" className={cx(styles["figure"], figure.length > 5 && styles["isLong"])}>
        <Digits text={figure} className={styles["digits"]} />
      </p>
      <p className={cx(styles["line"], blocked && styles["isBlocked"])}>{line}</p>
      <div className={styles["controls"]}>
        <button
          type="button"
          className={styles["primary"]}
          aria-disabled={task === null}
          onClick={control.press}
        >
          {control.running ? (
            <IconPlayerPauseFilled size={16} aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled size={16} aria-hidden="true" />
          )}
          {control.label}
        </button>
        <button
          type="button"
          className={styles["soft"]}
          aria-disabled={!control.active}
          onClick={() => control.active && tide.stop()}
        >
          <IconPlayerStopFilled size={14} aria-hidden="true" />
          Stop
        </button>
      </div>
    </div>
  )
}

function Details({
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
      <section className={styles["details"]} aria-labelledby="night-details">
        <h2 id="night-details">Nothing selected</h2>
        <p className={styles["quiet"]}>Select an arc, or a task from a list, to see it here.</p>
      </section>
    )
  const elsewhere = tide.timer !== null && tide.timer.taskId !== task.id
  return (
    <section className={styles["details"]} aria-labelledby="night-details">
      <h2 id="night-details">{task.title}</h2>
      <dl>
        <div>
          <dt>When</dt>
          <dd>{task.start === null ? "Unscheduled" : spanText(task.start, task.minutes)}</dd>
        </div>
        <div>
          <dt>Kind</dt>
          <dd>
            <CategoryIcon category={task.category} size={16} />
            {categoryName(task.category)}
          </dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>
            {lengthText(task.focused / 60)} of {lengthText(task.minutes)}
          </dd>
        </div>
      </dl>
      <div className={styles["actions"]}>
        <button type="button" className={styles["small"]} onClick={() => tide.toggleDone(task.id)}>
          {task.done ? "Reopen" : "Mark done"}
        </button>
        {elsewhere && !task.done && (
          <button type="button" className={styles["small"]} onClick={() => tide.start(task.id)}>
            Focus on this instead
          </button>
        )}
        <button type="button" className={styles["small"]} onClick={() => planner.place(task)}>
          {task.start === null ? "Set hour" : "Move"}
        </button>
        {task.start !== null && (
          <button
            type="button"
            className={styles["small"]}
            onClick={() => tide.unschedule(task.id)}
          >
            Unschedule
          </button>
        )}
        <button type="button" className={styles["small"]} onClick={() => edit(task)}>
          Edit
        </button>
        <button type="button" className={styles["small"]} onClick={() => tide.remove(task.id)}>
          Remove
        </button>
      </div>
    </section>
  )
}

function Week({ tide }: { readonly tide: Tide }) {
  const days = weekOf(tide.tasks).map((day) => ({ ...day, ...summarize(day.tasks) }))
  const [openId, setOpenId] = useState("tue")
  const open = days.find((day) => day.id === openId) ?? days[0]
  const all = summarize(days.flatMap((day) => day.tasks))
  return (
    <>
      <div className={styles["weekHead"]}>
        <h2>{WEEK_LABEL}</h2>
        <p className={styles["quiet"]}>
          {lengthText(all.focused)} focused of {lengthText(all.planned)} planned, {all.done} of{" "}
          {all.total} tasks done. Each ring fills to the share of its plan that was focused.
        </p>
      </div>
      <ul className={styles["rings"]}>
        {days.map((day, index) => (
          <li key={day.id}>
            <button
              type="button"
              aria-pressed={day.id === open?.id}
              onClick={() => setOpenId(day.id)}
            >
              <span className={styles["ringBox"]}>
                <svg viewBox="-50 -50 100 100" aria-hidden="true">
                  <circle r="42" className={styles["ringTrack"]} />
                  <circle
                    r="42"
                    className={cx(styles["ringFill"], styles["draws"])}
                    pathLength={1}
                    transform="rotate(-90)"
                    style={{
                      strokeDasharray: `${day.share} 2`,
                      animationDelay: `${index * 80}ms`,
                    }}
                  />
                </svg>
                <span className={styles["ringShare"]}>{Math.round(day.share * 100)}%</span>
              </span>
              <span className={styles["ringDay"]}>
                <span className={styles["longDay"]}>{day.weekday}</span>
                <span className={styles["shortDay"]}>{day.weekday.slice(0, 3)}</span>
              </span>
              <span className={styles["ringHours"]}>
                {lengthText(day.focused)}
                <span className="sr-only"> focused of {lengthText(day.planned)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open !== undefined && (
        <section key={open.id} className={styles["openDay"]} aria-labelledby="night-open">
          <svg viewBox="-270 -270 540 540" aria-hidden="true" className={styles["openRing"]}>
            <path d={arc(RADIUS, 9, 351)} className={styles["track"]} strokeWidth={BAND} />
            <Arcs tasks={open.tasks} draw />
          </svg>
          <div className={styles["openFacts"]}>
            <h3 id="night-open">
              {open.weekday} {open.date}
            </h3>
            <dl>
              <div>
                <dt>Planned</dt>
                <dd>{lengthText(open.planned)}</dd>
              </div>
              <div>
                <dt>Focused</dt>
                <dd>{lengthText(open.focused)}</dd>
              </div>
              <div>
                <dt>Done</dt>
                <dd>
                  {open.done} of {open.total}
                </dd>
              </div>
            </dl>
          </div>
          <ul className={styles["openTasks"]}>
            {open.tasks.map((task) => (
              <li key={task.id}>
                <CategoryIcon category={task.category} />
                <span className={styles["itemName"]}>{task.title}</span>
                <span className={styles["itemMeta"]}>
                  {task.start !== null && clockTime(task.start)}, {lengthText(task.focused / 60)} of{" "}
                  {lengthText(task.minutes)}
                  {task.done ? ", done" : ", not finished"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
