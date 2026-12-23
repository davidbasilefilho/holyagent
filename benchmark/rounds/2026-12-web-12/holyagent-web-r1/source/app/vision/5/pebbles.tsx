"use client"

import { Button } from "@base-ui/react/button"
import {
  IconBottle,
  IconCalendarPlus,
  IconCalendarWeek,
  IconCheck,
  IconPlayerStopFilled,
  IconPlus,
  IconRipple,
  IconStack3,
} from "@tabler/icons-react"
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { categoryOf, TODAY, WEEK } from "../../tide/data"
import {
  type CategoryId,
  DAY_START,
  formatClock,
  formatLength,
  formatSpan,
  formatTime,
  HOURS,
  leftOf,
  pastTotals,
  shareOf,
  totalsOf,
} from "../../tide/model"
import { cx, FastForward, Hidden, Messages, PlacingBar, TaskEditor } from "../../tide/parts"
import { isInside, type TaskDrag, useTaskDrag } from "../../tide/use-drag"
import { focusAction, taskActions, type Tide, useTide } from "../../tide/use-tide"
import {
  bendOf,
  depthOf,
  GRAIN,
  HOUR,
  JAR,
  labelsOf,
  outlineOf,
  pebbleSize,
  pileOf,
  slantOf,
  STREAM_HEIGHT,
  STREAM_PATH,
} from "./shapes"

import styles from "./pebbles.module.css"

/** A drop that passes its place a little and settles back. */
const SPRING =
  "linear(0, 0.009, 0.035 2.1%, 0.141, 0.281 6.7%, 0.723 12.9%, 0.938 16.7%, 1.017, 1.077, 1.108, 1.118 24.3%, 1.116, 1.104 29.9%, 1.079 32.8%, 1.031 39.6%, 1.008 43.1%, 0.991, 0.984 51%, 0.983 53.8%, 0.985 57.1%, 0.998 69.8%, 1.002 76.9%, 1)"

type View = "pile" | "stream" | "jar" | "week"

const VIEWS = [
  { id: "pile", name: "Pile", icon: IconStack3 },
  { id: "stream", name: "Stream", icon: IconRipple },
  { id: "jar", name: "Jar", icon: IconBottle },
  { id: "week", name: "Week", icon: IconCalendarWeek },
] as const

function Pebble({
  id,
  category,
  minutes,
  done = false,
  children,
}: {
  readonly id: string
  readonly category: CategoryId
  readonly minutes: number
  readonly done?: boolean
  readonly children?: ReactNode
}) {
  const { icon: Icon } = categoryOf(category)
  const { width, height } = pebbleSize(minutes)
  return (
    <span
      className={styles["pebble"]}
      data-category={category}
      data-done={done}
      style={{ width, height, borderRadius: outlineOf(id) }}
      aria-hidden="true"
    >
      {done ? (
        <IconCheck size={18} stroke={3} />
      ) : (
        <Icon size={minutes < 30 ? 16 : 20} stroke={2} />
      )}
      {children}
    </span>
  )
}

export function Pebbles() {
  const tide = useTide()
  const { store, state, held } = tide
  const [view, setView] = useState<View>("stream")
  const scroller = useRef<HTMLDivElement>(null)
  const stream = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLElement>(null)

  const locate = (x: number, y: number) => {
    if (!isInside(scroller.current, x, y) || stream.current === null) return null
    const box = stream.current.getBoundingClientRect()
    return DAY_START + ((y - box.top) / HOUR) * 60
  }
  const drag = useTaskDrag(store, {
    locate,
    overShelf: (x, y) => isInside(tray.current, x, y),
    scroller: () => scroller.current,
    axis: "y",
    ghost: "center",
    onLift: () => setView("stream"),
    settle: { duration: 720, easing: SPRING },
  })

  const showNow = (behavior: ScrollBehavior) => {
    const element = scroller.current
    if (element === null) return
    element.scrollTo({
      top: depthOf(store.getState().now / 60) - element.clientHeight * 0.4,
      behavior,
    })
  }
  useEffect(() => {
    showNow("instant")
    // Only as the page opens: from then on the person decides what is in view.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  const totals = totalsOf(state.tasks)

  return (
    <div className={cx(styles["theme"], styles["root"])}>
      <header className={styles["header"]}>
        <h1>
          {TODAY.weekday}
          <span>
            {TODAY.date} {TODAY.month}
          </span>
        </h1>
        <p>
          <strong>{formatLength(Math.floor(totals.focused))}</strong> of{" "}
          {formatLength(totals.planned)} focused,{" "}
          <strong>
            {totals.done} of {totals.count}
          </strong>{" "}
          tasks done
        </p>
        <Button
          className={styles["quiet"]}
          data-fallback-focus=""
          onClick={() => store.openEditor(null)}
        >
          <IconPlus size={20} stroke={2.5} aria-hidden="true" />
          Add task
        </Button>
      </header>

      <main className={styles["window"]}>
        <div className={styles["panels"]} data-view={view}>
          <Tray tide={tide} drag={drag} trayRef={tray} onSchedule={() => setView("stream")} />
          <section
            className={styles["streamPanel"]}
            data-panel="stream"
            aria-labelledby="pebble-stream"
          >
            <div className={styles["panelHead"]}>
              <h2 id="pebble-stream">Today’s stream</h2>
              <Button
                className={styles["small"]}
                onClick={() =>
                  showNow(
                    window.matchMedia("(prefers-reduced-motion: reduce)").matches
                      ? "instant"
                      : "smooth",
                  )
                }
              >
                Now, {formatTime(state.now / 60)}
              </Button>
            </div>
            <div className={styles["scroller"]} ref={scroller}>
              <Stream tide={tide} drag={drag} streamRef={stream} />
            </div>
            <div className={styles["foot"]}>
              {held?.mode === "keys" ? (
                <PlacingBar tide={tide} drag={drag} locate={locate} skin={styles} verb="Drop it" />
              ) : (
                <Actions tide={tide} />
              )}
            </div>
          </section>
          <Jar tide={tide} />
          <Week />
        </div>
      </main>

      <div className={styles["dock"]} data-view={view}>
        <Strip tide={tide} onOpen={() => setView("jar")} />
        <nav aria-label="Parts of the day">
          {VIEWS.map(({ id, name, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={view === id ? "page" : undefined}
              onClick={() => setView(id)}
            >
              <Icon size={22} aria-hidden="true" />
              {name}
            </button>
          ))}
        </nav>
      </div>

      {held?.mode === "pointer" ? (
        <div className={styles["ghost"]} ref={drag.ghostRef} aria-hidden="true">
          <Pebble id={held.task.id} category={held.task.category} minutes={held.task.minutes} />
        </div>
      ) : null}
      <TaskEditor
        tide={tide}
        skin={styles}
        mark={(category) => <Pebble id={category} category={category} minutes={15} />}
        waitingName="On the pile"
        preview={(category, minutes) => (
          <div className={styles["editorPebble"]} aria-hidden="true">
            <Pebble id="editor" category={category} minutes={minutes} />
          </div>
        )}
      />
      <Messages tide={tide} skin={styles} />
    </div>
  )
}

/** Lets the pebbles that stay behind roll to their new places when one leaves the tray. */
const useShift = (list: React.RefObject<HTMLElement | null>, key: string) => {
  const places = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const next = new Map<string, number>()
    for (const item of list.current?.querySelectorAll<HTMLElement>("[data-task-el]") ?? []) {
      const id = item.dataset["taskEl"] ?? ""
      const top = item.offsetTop
      const before = places.current.get(id)
      next.set(id, top)
      if (!still && before !== undefined && before !== top)
        item.animate([{ translate: `0 ${before - top}px` }, { translate: "0 0" }], {
          duration: 640,
          easing: SPRING,
        })
    }
    places.current = next
  }, [list, key])
}

function Tray({
  tide,
  drag,
  trayRef,
  onSchedule,
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly trayRef: React.RefObject<HTMLElement | null>
  readonly onSchedule: () => void
}) {
  const { store, state, waiting, held } = tide
  const list = useRef<HTMLUListElement>(null)
  useShift(list, waiting.map((task) => task.id).join(" "))
  return (
    <section
      className={styles["tray"]}
      data-panel="pile"
      ref={trayRef}
      aria-labelledby="pebble-pile"
      data-target={held?.mode === "pointer" && held.task.start !== null}
    >
      <div className={styles["panelHead"]}>
        <h2 id="pebble-pile">
          Pile <span>{waiting.filter((task) => !task.done).length}</span>
        </h2>
      </div>
      <ul ref={list}>
        {waiting.map((task) => (
          <li
            key={task.id}
            data-task-el={task.id}
            data-held={held?.task.id === task.id ? held.mode : undefined}
            data-selected={state.selectedId === task.id}
            data-done={task.done}
            onPointerDown={drag.lift(task)}
          >
            <button
              type="button"
              data-task-button=""
              aria-pressed={state.selectedId === task.id}
              onClick={() => store.select(task.id)}
            >
              <span className={styles["nest"]}>
                <Pebble
                  id={task.id}
                  category={task.category}
                  minutes={task.minutes}
                  done={task.done}
                />
              </span>
              <span className={styles["words"]}>
                <strong>{task.title}</strong>
                <span>{formatLength(task.minutes)}</span>
                <Hidden>
                  , {categoryOf(task.category).name}
                  {task.done ? ", done" : ""}
                </Hidden>
              </span>
            </button>
            {task.done ? null : (
              <Button
                className={styles["icon"]}
                data-no-drag=""
                aria-label={`Schedule ${task.title}`}
                title="Schedule"
                onClick={() => {
                  onSchedule()
                  store.pickUp(task.id, "keys")
                }}
              >
                <IconCalendarPlus size={20} aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {waiting.length === 0 ? (
        <p className={styles["empty"]}>
          The pile is empty. Add a task, or roll a pebble back from the stream.
        </p>
      ) : null}
    </section>
  )
}

function Stream({
  tide,
  drag,
  streamRef,
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly streamRef: React.RefObject<HTMLDivElement | null>
}) {
  const { store, state, agenda, held } = tide
  const now = depthOf(state.now / 60)
  const preview =
    held === undefined || held.start === null ? undefined : pebbleSize(held.task.minutes)
  return (
    <div className={styles["stream"]} ref={streamRef} style={{ height: STREAM_HEIGHT }}>
      <svg
        viewBox={`0 0 100 ${STREAM_HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        className={styles["water"]}
      >
        <defs>
          <clipPath id="pebble-past">
            <rect
              className={styles["past"]}
              x="-50"
              width="200"
              height={STREAM_HEIGHT}
              style={{ translate: `0 ${now - STREAM_HEIGHT}px` }}
            />
          </clipPath>
          <clipPath id="pebble-focused">
            {state.sessions.map((session) => (
              <rect
                key={`${session.taskId}-${session.from}`}
                x="-50"
                width="200"
                y={depthOf(session.from / 60)}
                height={Math.max(0, depthOf(session.to / 60) - depthOf(session.from / 60))}
              />
            ))}
          </clipPath>
        </defs>
        <path className={styles["bank"]} d={STREAM_PATH} />
        <path className={styles["bed"]} d={STREAM_PATH} />
        <path className={styles["bedPast"]} d={STREAM_PATH} clipPath="url(#pebble-past)" />
        <path className={styles["bedFocused"]} d={STREAM_PATH} clipPath="url(#pebble-focused)" />
        <path className={styles["ripples"]} d={STREAM_PATH} />
      </svg>
      {HOURS.map((hour) => {
        const bend = bendOf(hour * 60)
        return (
          <span
            key={hour}
            className={styles["hour"]}
            data-side={bend > 50 ? "right" : "left"}
            style={
              {
                top: depthOf(hour * 60),
                "--bend": `${bend}%`,
                "--slant": slantOf(hour * 60),
              } as CSSProperties
            }
          >
            {hour}
          </span>
        )
      })}
      <span
        className={styles["now"]}
        data-live={tide.isRunning}
        style={{ transform: `translateY(${now}px)` }}
        aria-hidden="true"
      />
      <ol aria-label="Scheduled tasks">
        {labelsOf(agenda).map(({ task, side, shift }) => {
          const middle = task.start + task.minutes / 2
          return (
            <li
              key={task.id}
              className={styles["rest"]}
              data-task-el={task.id}
              data-side={side}
              data-held={held?.task.id === task.id ? held.mode : undefined}
              data-selected={state.selectedId === task.id}
              data-live={state.timer?.taskId === task.id && tide.isRunning}
              data-done={task.done}
              style={
                {
                  top: depthOf(middle),
                  "--bend": `${bendOf(middle)}%`,
                  "--at": bendOf(middle),
                  "--shift": `${shift}px`,
                } as CSSProperties
              }
              onPointerDown={drag.lift(task)}
            >
              <button
                type="button"
                data-task-button=""
                data-task-body=""
                aria-pressed={state.selectedId === task.id}
                onClick={() => store.select(task.id)}
              >
                <Pebble
                  id={task.id}
                  category={task.category}
                  minutes={task.minutes}
                  done={task.done}
                />
                <span className={styles["label"]}>
                  <strong>{task.title}</strong>
                  <span>{formatSpan(task.start, task.minutes)}</span>
                  <Hidden>
                    , {categoryOf(task.category).name}
                    {task.done ? ", done" : ""}
                  </Hidden>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      {held === undefined || held.start === null || preview === undefined ? null : (
        <span
          className={styles["preview"]}
          data-preview=""
          data-overlap={held.overlap !== undefined}
          style={{
            top: depthOf(held.start + held.task.minutes / 2),
            left: `${bendOf(held.start + held.task.minutes / 2)}%`,
            width: preview.width,
            height: preview.height,
            borderRadius: outlineOf(held.task.id),
          }}
          aria-hidden="true"
        >
          <span>
            {held.overlap === undefined ? formatTime(held.start) : `Taken by ${held.overlap.title}`}
          </span>
        </span>
      )}
    </div>
  )
}

function Actions({ tide }: { readonly tide: Tide }) {
  const { store, state, selected } = tide
  if (selected === undefined)
    return <p className={styles["empty"]}>Pick a pebble to see what you can do with it.</p>
  return (
    <div className={styles["actions"]} role="toolbar" aria-label={`Actions for ${selected.title}`}>
      <p>{selected.title}</p>
      <div>
        {taskActions(store, state, selected, "To pile").map(({ key, label, icon: Icon, run }) => (
          <Button key={key} onClick={run}>
            <Icon size={20} aria-hidden="true" />
            {label === "Start focus" ? "Start" : label === "Mark done" ? "Done" : label}
          </Button>
        ))}
      </div>
    </div>
  )
}

function Jar({ tide }: { readonly tide: Tide }) {
  const { store, state, focus } = tide
  const main = useRef<HTMLButtonElement>(null)
  const action = focusAction(store, state, focus)
  const { pebbles, top } = pileOf(focus?.minutes ?? 30)
  const share = focus === undefined ? 0 : shareOf(focus)
  const settled = Math.floor((focus?.focused ?? 0) / (GRAIN * 60) + 0.001)
  // Below its floor while nothing has been focused, so an empty jar shows no wave.
  const level = share === 0 ? JAR.bottom + 12 : JAR.bottom - (JAR.bottom - top) * share
  const water = (className: string | undefined) => (
    <g
      className={className}
      data-live={tide.isRunning}
      style={{ transform: `translateY(${level.toFixed(2)}px)` }}
    >
      <path d="M-60 0C-40 -5 -20 -5 0 0S40 5 60 0S100 -5 120 0S160 5 180 0S220 -5 240 0S280 5 300 0V260H-60Z" />
    </g>
  )
  return (
    <section className={styles["jarPanel"]} data-panel="jar" aria-labelledby="pebble-jar">
      <div className={styles["panelHead"]}>
        <h2 id="pebble-jar">Jar</h2>
        <FastForward tide={tide} className={styles["small"]} />
      </div>
      <p className={styles["jarTitle"]}>{focus?.title ?? "Pick a pebble for the jar"}</p>
      <svg
        className={styles["jar"]}
        viewBox="0 0 220 280"
        role="img"
        aria-label={`${Math.round(share * 100)} percent of the jar is full`}
        data-category={focus?.category}
      >
        <defs>
          <clipPath id="pebble-glass">
            <path d="M50 30H170V44C170 54 198 58 198 84V240C198 256 188 266 172 266H48C32 266 22 256 22 240V84C22 58 50 54 50 44Z" />
          </clipPath>
        </defs>
        <path
          className={styles["glassBack"]}
          d="M50 30H170V44C170 54 198 58 198 84V240C198 256 188 266 172 266H48C32 266 22 256 22 240V84C22 58 50 54 50 44Z"
        />
        <g clipPath="url(#pebble-glass)" key={focus?.id}>
          {water(styles["jarWater"])}
          {pebbles.map((pebble, index) => (
            <g
              key={`${pebble.x}-${pebble.y}`}
              transform={`translate(${pebble.x} ${pebble.y}) rotate(${pebble.turn})`}
            >
              <ellipse
                className={index < settled ? styles["grain"] : styles["grainLeft"]}
                rx={pebble.rx}
                ry={pebble.ry}
                style={{ "--order": index } as CSSProperties}
              />
            </g>
          ))}
          {water(styles["jarFront"])}
        </g>
        <path
          className={styles["glass"]}
          d="M50 30H170V44C170 54 198 58 198 84V240C198 256 188 266 172 266H48C32 266 22 256 22 240V84C22 58 50 54 50 44Z"
        />
        <rect className={styles["lid"]} x="42" y="14" width="136" height="18" rx="8" />
        <path className={styles["shine"]} d="M38 96V190" />
      </svg>
      <p
        className={styles["digits"]}
        role="timer"
        aria-label="Time left"
        data-long={focus !== undefined && leftOf(focus) >= 3600}
      >
        {formatClock(focus === undefined ? 0 : leftOf(focus))}
      </p>
      <p className={styles["jarNote"]}>
        {focus === undefined
          ? "Nothing in the jar yet"
          : `left of ${formatLength(focus.minutes)}, ${formatLength(Math.floor(focus.focused / 60))} in the jar`}
      </p>
      <div className={styles["jarButtons"]}>
        <Button
          ref={main}
          className={styles["primary"]}
          disabled={action.disabled}
          onClick={action.run}
        >
          <action.icon size={20} aria-hidden="true" />
          {action.label}
        </Button>
        <Button
          className={styles["quiet"]}
          disabled={state.timer === null}
          focusableWhenDisabled
          onClick={() => {
            store.stop()
            main.current?.focus()
          }}
        >
          <IconPlayerStopFilled size={18} aria-hidden="true" />
          Stop
        </Button>
      </div>
    </section>
  )
}

/** On a phone, the timer and its button stay in view above the bar of views. */
function Strip({ tide, onOpen }: { readonly tide: Tide; readonly onOpen: () => void }) {
  const { store, state, focus } = tide
  const action = focusAction(store, state, focus)
  return (
    <aside className={styles["strip"]} aria-label="Timer">
      <button type="button" onClick={onOpen}>
        <strong>{formatClock(focus === undefined ? 0 : leftOf(focus))}</strong>
        <span>{focus?.title ?? "Pick a pebble"}</span>
        <Hidden>, open the jar</Hidden>
      </button>
      <Button className={styles["primary"]} disabled={action.disabled} onClick={action.run}>
        <action.icon size={18} aria-hidden="true" />
        {action.label}
      </Button>
    </aside>
  )
}

const DAYS = WEEK.map((day) => ({ ...day, ...pastTotals(day.tasks) }))
const ALL = pastTotals(WEEK.flatMap((day) => day.tasks))

/** The size of a pebble in a stack of the week, which has less room than the stream. */
const stackSize = (minutes: number) => ({
  width: Math.round(17 + Math.min(150, minutes) * 0.1),
  height: Math.round(13 + Math.min(150, minutes) * 0.15),
})

function Week() {
  const [open, setOpen] = useState(3)
  const day = DAYS[open]
  return (
    <section className={styles["week"]} data-panel="week" aria-labelledby="pebble-week">
      <div className={styles["panelHead"]}>
        <h2 id="pebble-week">Last week</h2>
      </div>
      <p className={styles["weekNote"]}>
        <strong>
          {ALL.done} of {ALL.count}
        </strong>{" "}
        tasks finished, <strong>{formatLength(ALL.focused)}</strong> focused of{" "}
        {formatLength(ALL.planned)} planned
      </p>
      <div className={styles["stacks"]}>
        {DAYS.map((entry, index) => (
          <button
            key={entry.date}
            type="button"
            aria-pressed={index === open}
            onClick={() => setOpen(index)}
          >
            <span className={styles["stack"]} aria-hidden="true">
              {entry.tasks
                .toSorted((a, b) => Number(b.done) - Number(a.done) || b.minutes - a.minutes)
                .map((task, place) => (
                  <span
                    key={task.title}
                    data-category={task.category}
                    data-done={task.done}
                    style={
                      {
                        ...stackSize(task.minutes),
                        borderRadius: outlineOf(task.title),
                        "--order": index * 2 + place,
                      } as CSSProperties
                    }
                  />
                ))}
            </span>
            {entry.short}
            <Hidden>
              , {entry.done} of {entry.count} tasks finished
            </Hidden>
          </button>
        ))}
      </div>
      <p className={styles["key"]} aria-hidden="true">
        <span data-kind="done" /> Finished <span data-kind="open" /> Only planned
      </p>
      {day === undefined ? null : (
        <div className={styles["dayCard"]} key={day.date}>
          <h3>
            {day.weekday} {day.date}
          </h3>
          <p>
            {formatLength(day.focused)} focused of {formatLength(day.planned)}
          </p>
          <ul>
            {day.tasks.map((task) => {
              const { icon: Icon } = categoryOf(task.category)
              return (
                <li key={task.title} data-done={task.done}>
                  <span
                    className={styles["dot"]}
                    data-category={task.category}
                    data-done={task.done}
                  >
                    <Icon size={15} aria-hidden="true" />
                  </span>
                  <span>
                    {task.title}
                    {task.done ? null : <Hidden>, not finished</Hidden>}
                  </span>
                  <span>
                    {task.focused}/{task.minutes} min
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
