"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCheck,
  IconClockPlus,
  IconListDetails,
  IconMoon,
  IconPlus,
  IconStack2,
} from "@tabler/icons-react"
import Link from "next/link"
import { type CSSProperties, type PointerEvent as ReactPointerEvent, useRef, useState } from "react"

import type { PastDay, Task } from "../../tide/data"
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
import { comeIntoView } from "../../tide/motion"
import {
  CategoryIcon,
  describeTask,
  Digits,
  DragGhost,
  Hidden,
  IconButton,
  MiniTimer,
  PlacingBar,
  SpeedToggle,
  taskActions,
  TimerControls,
  Toasts,
} from "../../tide/parts"
import { TaskEditor, useEditor } from "../../tide/task-editor"
import { clockTime, duration, progress, remaining, span } from "../../tide/time"
import { type Placing, usePlacing } from "../../tide/use-placing"
import { type Tide, useTide } from "../../tide/use-tide"
import { round } from "./fonts"
import { angleOf, arc, minuteAt, piece, RADIUS, SIZE, turnTo, WIDTH } from "./ring"

import s from "./nocturne.module.css"

const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => index + 6)
const theme = `${round.variable} ${s["theme"]}`
const HALF = SIZE / 2

const middle = (task: Task) => angleOf((task.start ?? DAY_START) + task.minutes / 2)
const at = (angle: number) => ({ "--angle": `${angle.toFixed(2)}deg` }) as CSSProperties

/** Vision 3: a ring of hours at night, a hand that sweeps it and one large readout. */
export function Nocturne() {
  const tide = useTide()
  const editor = useEditor()
  const [view, setView] = useState<"day" | "week">("day")
  const [list, setList] = useState<"waiting" | "agenda">("waiting")
  const ring = useRef<SVGSVGElement>(null)
  // Where in the task a drag took hold, in minutes, and where a press on the ring began.
  const grabbed = useRef(0)
  const press = useRef<{ readonly id: string; readonly x: number; readonly y: number } | null>(null)

  const { selected, timed, timer, totals } = tide

  // Selecting a task turns the ring until it is at the top, the short way round.
  const goal = selected?.start == null ? null : middle(selected)
  const [turned, setTurned] = useState(() => ({ goal, turn: goal === null ? 0 : -goal }))
  if (goal !== null && goal !== turned.goal) setTurned({ goal, turn: turnTo(goal, turned.turn) })

  /** The minute of the ring under a point of the screen, or null off the ring. */
  const minuteUnder = (x: number, y: number, inner: number, outer: number) => {
    const box = ring.current?.getBoundingClientRect()
    if (box === undefined) return null
    const dx = x - box.left - box.width / 2
    const dy = y - box.top - box.height / 2
    const far = (Math.hypot(dx, dy) / box.width) * SIZE
    if (far < inner || far > outer) return null
    return minuteAt((Math.atan2(dx, -dy) * 180) / Math.PI - turned.turn)
  }

  const placing = usePlacing(tide, {
    taken: "refuse",
    onBegin: () => {
      setView("day")
      comeIntoView(ring)
    },
    locate: (x, y) => {
      const minute = minuteUnder(x, y, 90, 350)
      return minute === null ? null : minute - grabbed.current
    },
  })
  const preview = placing.placing

  const holdItem = (task: Task) => (event: ReactPointerEvent<Element>) => {
    grabbed.current = task.minutes / 2
    placing.hold(task, true)(event)
  }
  const pressRing = (event: ReactPointerEvent<Element>) => {
    const reach = WIDTH / 2 + 8
    const minute = minuteUnder(event.clientX, event.clientY, RADIUS - reach, RADIUS + reach)
    if (minute === null) return
    const task = tide.scheduled.find(
      ({ start, minutes }) => start !== null && minute >= start && minute <= start + minutes,
    )
    if (task === undefined || task.start === null) return
    grabbed.current = minute - task.start
    press.current = { id: task.id, x: event.clientX, y: event.clientY }
    placing.hold(task, true)(event)
  }
  const releaseRing = (event: ReactPointerEvent<Element>) => {
    const from = press.current
    press.current = null
    if (from !== null && Math.hypot(event.clientX - from.x, event.clientY - from.y) < 5)
      tide.select(from.id)
  }

  const next = tide.scheduled.find(({ start, done }) => !done && (start ?? 0) > tide.now)

  return (
    <div className={`${theme} ${s["page"]}`} data-view={view}>
      <header className={s["head"]}>
        <Link href="/" prefetch={false} className={s["brand"]}>
          Tide
        </Link>
        <h1 className={s["date"]}>
          {TODAY.weekday} <span>{`${TODAY.day} ${TODAY.month}`}</span>
        </h1>
        <p className={s["totals"]}>
          {duration(totals.focused)} focused of {duration(totals.planned)}, {totals.done} of{" "}
          {totals.tasks} done
        </p>
        {timer === null ? null : (
          <MiniTimer
            tide={tide}
            onOpen={() => setView("day")}
            classes={{
              strip: s["mini"],
              open: s["miniOpen"],
              primary: s["button"],
              stop: s["button"],
            }}
          />
        )}
        <ToggleGroup
          aria-label="View"
          className={s["switch"]}
          value={[view]}
          onValueChange={([chosen]) => {
            if (chosen !== undefined) setView(chosen)
          }}
        >
          <Toggle value="day" className={s["switchItem"]}>
            Day
          </Toggle>
          <Toggle value="week" className={s["switchItem"]}>
            Week
          </Toggle>
        </ToggleGroup>
      </header>

      {view === "week" ? (
        <Week />
      ) : (
        <main className={s["day"]} data-list={list}>
          <section className={s["stage"]} aria-label="The day as a clock">
            <div className={s["dial"]}>
              <svg
                ref={ring}
                viewBox={`0 0 ${SIZE} ${SIZE}`}
                aria-hidden="true"
                className={s["ring"]}
                style={{ "--turn": `${turned.turn}deg` } as CSSProperties}
                data-hold={preview !== null}
                onPointerDown={pressRing}
                onPointerUp={releaseRing}
              >
                <g transform={`translate(${HALF} ${HALF})`}>
                  <g className={s["turning"]}>
                    <path
                      d={arc(RADIUS, angleOf(DAY_START), angleOf(DAY_END))}
                      className={s["track"]}
                      strokeWidth={WIDTH}
                    />
                    {HOURS.map((hour) => (
                      <path
                        key={hour}
                        d={`M0 ${-(RADIUS + WIDTH / 2)} V${-(RADIUS + WIDTH / 2 - 8)}`}
                        transform={`rotate(${angleOf(hour * 60).toFixed(2)})`}
                        className={s["tick"]}
                      />
                    ))}
                    {tide.scheduled.map((task) => (
                      <Arc
                        key={`${task.id}-${task.start}-${task.minutes}`}
                        task={task}
                        selected={selected?.id === task.id}
                        lifted={preview?.task.id === task.id}
                      />
                    ))}
                    {preview !== null && preview.start !== null ? (
                      <PreviewArc placing={preview} start={preview.start} />
                    ) : null}
                    <g className={s["nowTick"]} style={at(angleOf(tide.now))}>
                      <path d={`M0 ${-(RADIUS + 6)} V${-(RADIUS + WIDTH / 2 + 10)}`} />
                      <path d={`M0 ${-(RADIUS + 6)} V${-(RADIUS + WIDTH / 2 + 10)}`} />
                    </g>
                  </g>
                  {HOURS.map((hour) => (
                    <text
                      key={hour}
                      className={s["hour"]}
                      data-near={Math.abs(hour * 60 - tide.now) < 26}
                      style={{ ...at(angleOf(hour * 60)), "--out": "-296px" } as CSSProperties}
                    >
                      {String(hour).padStart(2, "0")}
                    </text>
                  ))}
                  <text
                    className={s["nowText"]}
                    style={{ ...at(angleOf(tide.now)), "--out": "-299px" } as CSSProperties}
                  >
                    {clockTime(tide.now)}
                  </text>
                  <g
                    className={s["glyph"]}
                    style={{ ...at(0), "--out": `${-RADIUS}px` } as CSSProperties}
                  >
                    <IconMoon x={-9} y={-9} size={18} stroke={1.5} className={s["moon"]} />
                  </g>
                  {tide.scheduled.map((task) => (
                    <g
                      key={task.id}
                      className={s["glyph"]}
                      data-done={task.done}
                      data-lifted={preview?.task.id === task.id}
                      style={{ ...at(middle(task)), "--out": `${-RADIUS + 9}px` } as CSSProperties}
                    >
                      <g transform="translate(-10 -10)">
                        {task.done ? (
                          <IconCheck size={20} stroke={2} />
                        ) : (
                          <CategoryIcon category={task.category} size={20} stroke={1.75} />
                        )}
                      </g>
                    </g>
                  ))}
                  <Hand tide={tide} />
                </g>
              </svg>
              <Readout tide={tide} placing={preview} next={next} />
            </div>
            <div className={s["controls"]}>
              {preview?.mode === "keys" ? (
                <PlacingBar
                  api={placing}
                  place="Place"
                  classes={{
                    bar: s["placing"],
                    text: s["placingText"],
                    button: s["button"],
                    primary: s["primary"],
                  }}
                />
              ) : timed === undefined ? null : (
                <TimerControls
                  tide={tide}
                  task={timed}
                  classes={{ primary: s["primary"], stop: s["button"] }}
                  size={18}
                />
              )}
            </div>
            <SpeedToggle tide={tide} className={s["speed"]} />
          </section>

          <ToggleGroup
            aria-label="List"
            className={`${s["switch"]} ${s["lists"]}`}
            value={[list]}
            onValueChange={([chosen]) => {
              if (chosen !== undefined) setList(chosen)
            }}
          >
            <Toggle value="waiting" className={s["switchItem"]}>
              <IconStack2 size={18} stroke={1.75} aria-hidden="true" />
              Unscheduled
            </Toggle>
            <Toggle value="agenda" className={s["switchItem"]}>
              <IconListDetails size={18} stroke={1.75} aria-hidden="true" />
              Agenda
            </Toggle>
          </ToggleGroup>

          <section
            className={s["waiting"]}
            aria-labelledby="v3-waiting"
            data-shelf=""
            data-over={preview?.toShelf === true}
          >
            <div className={s["listHead"]}>
              <h2 id="v3-waiting">Unscheduled</h2>
              <button type="button" className={s["button"]} onClick={editor.create}>
                <IconPlus size={18} stroke={1.75} aria-hidden="true" />
                New task
              </button>
            </div>
            <ul className={s["list"]}>
              {tide.waiting.map((task) => (
                <li
                  key={task.id}
                  className={s["item"]}
                  data-kind={task.category}
                  data-selected={selected?.id === task.id}
                  data-done={task.done}
                  data-lifted={preview?.task.id === task.id}
                  onPointerDown={holdItem(task)}
                >
                  <button
                    type="button"
                    data-task={task.id}
                    aria-pressed={selected?.id === task.id}
                    className={s["itemMain"]}
                    onClick={() => tide.select(task.id)}
                  >
                    <span className={s["badge"]}>
                      <CategoryIcon category={task.category} size={18} />
                    </span>
                    <span className={s["itemTitle"]}>{task.title}</span>
                    <span className={s["itemMeta"]}>
                      <Hidden>, {categoryName(task.category)}, </Hidden>
                      {duration(task.minutes)}
                      {task.done ? ", done" : ""}
                    </span>
                  </button>
                  <IconButton
                    label="Place on the ring"
                    detail={task.title}
                    icon={IconClockPlus}
                    className={s["iconButton"]}
                    tipClass={`${theme} ${s["tip"]}`}
                    onClick={() => placing.begin(task)}
                  />
                </li>
              ))}
            </ul>
            {tide.waiting.length === 0 ? (
              <p className={s["quiet"]}>No task is waiting. Drag an arc here to take it off.</p>
            ) : null}
          </section>

          <section className={s["agenda"]} aria-labelledby="v3-agenda">
            <div className={s["listHead"]}>
              <h2 id="v3-agenda">Agenda</h2>
            </div>
            <ol className={s["list"]}>
              {tide.scheduled.map((task) => (
                <li
                  key={task.id}
                  className={s["item"]}
                  data-kind={task.category}
                  data-selected={selected?.id === task.id}
                  data-done={task.done}
                >
                  <button
                    type="button"
                    data-task={task.id}
                    aria-pressed={selected?.id === task.id}
                    className={s["row"]}
                    onClick={() => tide.select(task.id)}
                  >
                    <span className={s["rowTime"]}>{clockTime(task.start ?? 0)}</span>
                    <span className={s["badge"]}>
                      {task.done ? (
                        <IconCheck size={16} stroke={2} aria-hidden="true" />
                      ) : (
                        <CategoryIcon category={task.category} size={16} />
                      )}
                    </span>
                    <span className={s["itemTitle"]}>{task.title}</span>
                    <Hidden>, {describeTask(task)}</Hidden>
                  </button>
                </li>
              ))}
            </ol>
          </section>

          <section className={s["details"]} aria-labelledby="v3-details">
            {selected === undefined ? (
              <>
                <h2 id="v3-details">No task selected</h2>
                <p className={s["quiet"]}>Choose an arc, or a task from a list.</p>
              </>
            ) : (
              <>
                <h2 id="v3-details">{selected.title}</h2>
                <p className={s["quiet"]}>
                  {categoryName(selected.category)},{" "}
                  {selected.start === null
                    ? duration(selected.minutes)
                    : span(selected.start, selected.minutes)}
                </p>
                <div className={s["actions"]}>
                  {taskActions(selected, {
                    tide,
                    placing,
                    edit: editor.edit,
                    words: { place: "Place", unschedule: "Take off" },
                  })
                    .filter(({ id }) => id !== "start")
                    .map(({ id, label, icon: Icon, run }) => (
                      <button key={id} type="button" className={s["button"]} onClick={run}>
                        <Icon size={18} stroke={1.75} aria-hidden="true" />
                        {label}
                      </button>
                    ))}
                </div>
              </>
            )}
          </section>
        </main>
      )}

      <DragGhost api={placing} className={s["ghost"]} fit={false}>
        {preview === null ? null : (
          <span className={s["ghostChip"]} data-kind={preview.task.category}>
            <CategoryIcon category={preview.task.category} size={18} />
            {preview.task.title}
          </span>
        )}
      </DragGhost>
      <TaskEditor
        tide={tide}
        editor={editor}
        classes={{ ...s, theme }}
        mark={(category) => (
          <span className={s["badge"]} data-kind={category}>
            <CategoryIcon category={category} size={16} />
          </span>
        )}
      />
      <Toasts
        classes={{ viewport: `${theme} ${s["toasts"]}`, toast: s["toast"], undo: s["undo"] }}
      />
    </div>
  )
}

/** A task on the ring, with the part of it that has been focused as a rail along its inside. */
function Arc({
  task,
  selected,
  lifted,
}: {
  readonly task: Task
  readonly selected: boolean
  readonly lifted: boolean
}) {
  const from = angleOf(task.start ?? DAY_START) + 0.35
  const to = angleOf((task.start ?? DAY_START) + task.minutes) - 0.35
  const rail = RADIUS - WIDTH / 2 - 10
  return (
    <g
      data-kind={task.category}
      data-done={task.done}
      data-lifted={lifted}
      className={s["arcGroup"]}
    >
      <path d={arc(RADIUS, from, to)} pathLength={1} className={s["arc"]} strokeWidth={WIDTH} />
      {selected ? <path d={arc(RADIUS + WIDTH / 2 + 5, from, to)} className={s["mark"]} /> : null}
      <path d={arc(rail, from, to)} className={s["rail"]} />
      <path
        d={arc(rail, from, to)}
        pathLength={1}
        className={s["railFill"]}
        strokeDasharray={`${progress(task)} 2`}
        visibility={task.focused > 0 ? "visible" : "hidden"}
      />
    </g>
  )
}

/** Where a task would land: a dashed piece of the ring, in rose when another task is there. */
function PreviewArc({ placing, start }: { readonly placing: Placing; readonly start: number }) {
  const inner = RADIUS - WIDTH / 2
  return (
    <path
      d={piece(inner, inner + WIDTH, angleOf(start), angleOf(start + placing.task.minutes))}
      className={s["preview"]}
      data-clash={placing.clash !== undefined}
    />
  )
}

/** The hand of the timer: it stands where the focus on its task has come to, and sweeps on. */
function Hand({ tide }: { readonly tide: Tide }) {
  const task = tide.find(tide.timer?.taskId)
  if (task === undefined || task.start === null) return null
  return (
    <g
      className={s["hand"]}
      data-running={tide.running}
      style={at(angleOf(task.start + task.focused / 60))}
    >
      <path d="M-1.6 -172 L-1 -280 H1 L1.6 -172 Z" />
      <circle cy={-172} r={6} />
    </g>
  )
}

/** The middle of the ring: one line, one large number and one line, about what is happening. */
function Readout({
  tide,
  placing,
  next,
}: {
  readonly tide: Tide
  readonly placing: Placing | null
  readonly next: Task | undefined
}) {
  const { timed, timer, finished } = tide
  if (placing !== null)
    return (
      <div className={s["readout"]} data-clash={placing.clash !== undefined}>
        <p className={s["readoutTop"]}>{placing.task.title}</p>
        <p className={s["figure"]}>{placing.start === null ? "--:--" : clockTime(placing.start)}</p>
        <p className={s["readoutLow"]}>
          {placing.toShelf
            ? "Let go to take it off the ring"
            : placing.start === null
              ? "Move it onto the ring"
              : placing.clash === undefined
                ? `lands here, until ${clockTime(placing.start + placing.task.minutes)}`
                : `${placing.clash.title} is there`}
        </p>
      </div>
    )
  if (timed === undefined)
    return (
      <div className={s["readout"]}>
        <p className={s["readoutTop"]}>Now</p>
        <p className={s["figure"]}>{clockTime(tide.now)}</p>
        <p className={s["readoutLow"]}>
          {next === undefined
            ? "Nothing more is planned"
            : `${next.title} at ${clockTime(next.start ?? 0)}`}
        </p>
      </div>
    )
  return (
    <div className={s["readout"]}>
      <p className={s["readoutTop"]}>{timed.title}</p>
      <p className={s["figure"]}>
        <Digits seconds={remaining(timed)} />
      </p>
      <output className={s["readoutLow"]}>
        {finished?.id === timed.id
          ? "The planned time is used up"
          : timer === null
            ? `left of ${duration(timed.minutes)}`
            : timer.running
              ? "left, running"
              : "left, paused"}
      </output>
    </div>
  )
}

const share = (day: PastDay) => day.focused / day.planned

/** Last week: seven rings, each filled to the share of its plan, and the chosen day beneath. */
function Week() {
  const [chosen, setChosen] = useState(BEST_DAY.id)
  const day = WEEK.find(({ id }) => id === chosen) ?? BEST_DAY
  return (
    <main className={s["week"]}>
      <div className={s["weekHead"]}>
        <h2>Last week</h2>
        <p className={s["quiet"]}>
          {WEEK_TOTALS.range}. {duration(WEEK_TOTALS.focused)} focused of{" "}
          {duration(WEEK_TOTALS.planned)} planned, {WEEK_TOTALS.done} of {WEEK_TOTALS.tasks} tasks
          done.
        </p>
      </div>
      <ul className={s["rings"]}>
        {WEEK.map((entry, index) => (
          <li key={entry.id}>
            <button
              type="button"
              className={s["dayRing"]}
              aria-pressed={entry.id === day.id}
              onClick={() => setChosen(entry.id)}
            >
              <span className={s["miniDial"]}>
                <svg viewBox="-60 -60 120 120" aria-hidden="true">
                  <circle r={50} className={s["miniTrack"]} />
                  <circle
                    r={50}
                    pathLength={1}
                    transform="rotate(-90)"
                    className={s["miniFill"]}
                    strokeDasharray={`${share(entry).toFixed(3)} 2`}
                    style={{ "--index": index } as CSSProperties}
                  />
                </svg>
                <span>{Math.round(share(entry) * 100)}%</span>
              </span>
              <span className={s["dayName"]}>{entry.weekday}</span>
              <span className={s["dayTime"]}>
                {duration(entry.focused)}
                <Hidden> focused of {duration(entry.planned)} planned</Hidden>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className={s["weekDetail"]}>
        <section aria-labelledby="v3-day" key={day.id} className={s["dayDetail"]}>
          <h3 id="v3-day">
            {day.weekday} {day.day} December
          </h3>
          <p className={s["quiet"]}>
            {duration(day.focused)} focused of {duration(day.planned)} planned, {day.done} of{" "}
            {day.tasks.length} tasks done
          </p>
          <ul className={s["past"]}>
            {day.tasks.map((task) => (
              <li key={task.id} data-kind={task.category} data-done={task.done}>
                <span className={s["badge"]}>
                  <CategoryIcon category={task.category} size={16} />
                </span>
                <span className={s["itemTitle"]}>
                  {task.title}
                  <Hidden>, {categoryName(task.category)}</Hidden>
                </span>
                <span className={s["gauge"]} aria-hidden="true">
                  <span style={{ width: `${(task.focused / task.planned) * 100}%` }} />
                </span>
                <span className={s["pastTime"]}>
                  {task.focused} of {task.planned} min
                </span>
                <span className={s["pastState"]}>{task.done ? "Done" : "Open"}</span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="v3-kinds" className={s["kindsOfWeek"]}>
          <h3 id="v3-kinds">Where the focus went</h3>
          <ul>
            {WEEK_CATEGORIES.map(({ id, name, focused }) => (
              <li key={id} data-kind={id}>
                <span className={s["badge"]}>
                  <CategoryIcon category={id} size={16} />
                </span>
                {name}
                <span>{duration(focused)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  )
}
