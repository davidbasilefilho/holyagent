"use client"

import { Popover } from "@base-ui/react/popover"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconBottle,
  IconCircles,
  IconClockHour4,
  IconPlus,
  IconRipple,
  IconStack3,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react"

import {
  Announcer,
  FocusControls,
  Grip,
  InBrowser,
  NoticeStrip,
  PlacingBar,
  TaskActions,
  TaskFacts,
} from "../../../components/parts"
import { TaskDialog, useEditing } from "../../../components/task-dialog"
import { useDrag } from "../../../lib/drag"
import { type Category, CATEGORY_NAMES, type Task } from "../../../lib/example-data"
import { calm, useFlip } from "../../../lib/motion"
import {
  type PlannerState,
  todayAsPast,
  totalsOf,
  useNow,
  usePlanner,
  useView,
  waitingOf,
} from "../../../lib/planner"
import {
  clamp,
  dateParts,
  DAY_END,
  DAY_LENGTH,
  DAY_START,
  duration,
  minuteOf,
  span,
} from "../../../lib/time"
import { Jar, TimeLeft } from "./jar"
import { Pebble, Stone } from "./pebble"
import { Stacks } from "./stacks"
import { Stream } from "./stream"

import styles from "./pebbles.module.css"

const rounded = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-rounded",
})
const theme = `${styles["theme"] ?? ""} ${rounded.variable}`

const VIEWS = ["pile", "stream", "jar", "week"] as const
type View = (typeof VIEWS)[number]

/** A drop that overshoots a little and settles. */
const SPRING =
  "linear(0, 0.16 6%, 0.55 15%, 0.88 24%, 1.07 34%, 1.1 40%, 1.05 52%, 0.99 66%, 0.985 74%, 1)"

const stone = (category: Category): ReactNode => (
  <Stone name={category} category={category} minutes={45} hollow={false} />
)

function Today({ state }: { readonly state: PlannerState }) {
  const now = useNow(state.timer.since === null ? 60_000 : 1000)
  const { planned, focused, done, count } = totalsOf(todayAsPast(state, now))
  return (
    <p className={styles.today}>
      {duration(Math.floor(focused))} of {duration(planned)} focused, {done} of {count} done
    </p>
  )
}

function Page() {
  const { planner, state } = usePlanner()
  const editing = useEditing()
  const [view, setView] = useView<View>(state, { day: "stream", waiting: "pile" })
  const [asked, setAsked] = useState(false)
  // What the popover shows while it closes, once its pebble is gone.
  const [last, setLast] = useState<Task | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const bed = useRef<HTMLDivElement>(null)

  useFlip(root, planner, {
    duration: 640,
    easing: SPRING,
    enter: { opacity: 0, scale: "0.5" },
  })

  const minuteAtY = (y: number) => {
    const box = bed.current?.getBoundingClientRect()
    return box === undefined ? 0 : DAY_START + ((y - box.top) / box.height) * DAY_LENGTH
  }
  const { lift, grab, ghost } = useDrag({
    planner,
    scroller,
    center: true,
    onLift: () => {
      setAsked(false)
      setView((current) => (current === "pile" ? "stream" : current))
    },
    minuteAt: ({ pointer }) => {
      const box = scroller.current?.getBoundingClientRect()
      if (box === undefined || pointer.x < box.left || pointer.x > box.right) return null
      if (pointer.y < box.top || pointer.y > box.bottom) return null
      return minuteAtY(pointer.y)
    },
  })

  const reveal = (minute: number, behavior: ScrollBehavior) => {
    const area = scroller.current
    if (area === null) return
    const share = (clamp(minute, DAY_START, DAY_END) - DAY_START) / DAY_LENGTH
    area.scrollTo({
      top: share * area.scrollHeight - area.clientHeight * 0.35,
      behavior: calm() ? "instant" : behavior,
    })
  }
  useEffect(() => reveal(minuteOf(Date.now()), "instant"), [])
  const placed = state.placing?.start
  useEffect(() => {
    if (placed !== undefined) reveal(placed, "smooth")
  }, [placed])

  const waiting = waitingOf(state.tasks)
  const selected = state.tasks.find(({ id }) => id === state.selected)
  const shown = selected ?? last
  const focus = state.tasks.find(({ id }) => id === state.timer.id) ?? selected
  const date = dateParts(planner.today)
  const pick = (id: string) => {
    planner.select(id)
    setLast(state.tasks.find((task) => task.id === id) ?? null)
    setAsked(true)
  }
  const anchor = () =>
    root.current?.querySelector<HTMLElement>(`[data-task="${state.selected}"]`) ?? null

  return (
    <div ref={root} className={`${styles.page} ${theme}`} data-view={view}>
      <header className={styles.top}>
        <h1>
          {date.weekday} <span>{`${date.day} ${date.month}`}</span>
        </h1>
        <Today state={state} />
      </header>

      <main className={styles.window}>
        <div className={styles.board} style={{ "--index": VIEWS.indexOf(view) } as CSSProperties}>
          <section
            className={styles.pile}
            data-panel="pile"
            aria-labelledby="pile-title"
            data-home=""
            data-over={lift?.home || undefined}
          >
            <header>
              <h2 id="pile-title">Pile</h2>
              <button type="button" data-add="" className={styles.add} onClick={editing.add}>
                <IconPlus aria-hidden="true" size={18} stroke={2.5} />
                Add task
              </button>
            </header>
            {waiting.length === 0 && (
              <p className={styles.empty}>The tray is empty. Every pebble is in the stream.</p>
            )}
            <ul>
              {waiting.map((task) => (
                <li
                  key={task.id}
                  data-flip={task.id}
                  data-scope="pile"
                  data-selected={task.id === state.selected || undefined}
                  data-lifted={task.id === lift?.task.id || undefined}
                  onPointerDown={grab(task)}
                >
                  <Grip planner={planner} task={task}>
                    <Pebble
                      name={task.id}
                      category={task.category}
                      minutes={task.minutes}
                      done={task.done}
                    />
                  </Grip>
                  <button
                    type="button"
                    data-task={task.id}
                    className={styles.label}
                    aria-pressed={task.id === state.selected}
                    onClick={() => pick(task.id)}
                  >
                    <span className={styles.title} data-done={task.done || undefined}>
                      {task.title}
                    </span>
                    <span aria-hidden="true" className={styles.small}>
                      {duration(task.minutes)}
                    </span>
                    <TaskFacts task={task} />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className={styles.stream} data-panel="stream" aria-labelledby="stream-title">
            <header>
              <h2 id="stream-title">Stream</h2>
              <button
                type="button"
                className={styles.add}
                onClick={() => reveal(minuteOf(Date.now()), "smooth")}
              >
                <IconClockHour4 aria-hidden="true" size={18} stroke={2.5} />
                Now
              </button>
            </header>
            <div ref={scroller} className={styles.scroller}>
              <Stream
                state={state}
                lift={lift}
                grab={grab}
                bedRef={bed}
                onPick={pick}
                onPlace={(y) => {
                  const task = state.tasks.find(({ id }) => id === state.placing?.id)
                  if (task !== undefined)
                    planner.schedule(
                      task.id,
                      Math.round((minuteAtY(y) - task.minutes / 2) / 15) * 15,
                    )
                }}
              />
            </div>
          </section>

          <section className={styles.focus} data-panel="jar" aria-labelledby="jar-title">
            <header>
              <h2 id="jar-title">Jar</h2>
              {state.timer.id !== null && (
                <span className={styles.status}>
                  {state.timer.since === null ? "Paused" : "Filling"}
                </span>
              )}
            </header>
            {focus === undefined ? (
              <p className={styles.empty}>Pick a pebble and its jar stands ready here.</p>
            ) : (
              <>
                <div className={styles.about}>
                  <h3>{focus.title}</h3>
                  <p>
                    {CATEGORY_NAMES[focus.category]},{" "}
                    {focus.start === null ? "still in the pile" : span(focus.start, focus.minutes)}
                  </p>
                </div>
                <Jar state={state} task={focus} />
                <FocusControls planner={planner} state={state} task={focus} />
              </>
            )}
          </section>

          <section className={styles.week} data-panel="week" aria-labelledby="week-title">
            <header>
              <h2 id="week-title">Past week</h2>
            </header>
            <Stacks planner={planner} state={state} />
          </section>
        </div>
      </main>

      <footer>
        <ToggleGroup
          aria-label="Part of the planner"
          className={styles.bar}
          value={[view]}
          onValueChange={([next]) => {
            if (next !== undefined) setView(next as View)
          }}
        >
          <Toggle value="pile">
            <IconCircles aria-hidden="true" size={22} />
            Pile
          </Toggle>
          <Toggle value="stream">
            <IconRipple aria-hidden="true" size={22} />
            Stream
          </Toggle>
          <Toggle value="jar">
            <IconBottle aria-hidden="true" size={22} />
            <span>
              Jar
              {focus !== undefined && state.timer.id === focus.id && (
                <>
                  {" "}
                  <TimeLeft state={state} task={focus} />
                </>
              )}
            </span>
          </Toggle>
          <Toggle value="week">
            <IconStack3 aria-hidden="true" size={22} />
            Week
          </Toggle>
        </ToggleGroup>
      </footer>

      <Popover.Root open={asked && selected !== undefined} onOpenChange={setAsked}>
        <Popover.Portal>
          <Popover.Positioner
            anchor={anchor}
            sideOffset={10}
            collisionPadding={12}
            className={`${theme} ${styles.over}`}
          >
            <Popover.Popup
              className={styles.pop}
              finalFocus={() =>
                planner.get().placing === null && planner.get().selected !== null ? anchor() : false
              }
            >
              {shown !== null && (
                <>
                  <Popover.Title>{shown.title}</Popover.Title>
                  <Popover.Description>
                    {CATEGORY_NAMES[shown.category]},{" "}
                    {shown.start === null
                      ? `${duration(shown.minutes)}, in the pile`
                      : span(shown.start, shown.minutes)}
                  </Popover.Description>
                  <TaskActions
                    planner={planner}
                    state={state}
                    task={shown}
                    onEdit={editing.edit}
                    back="Pile"
                    onAct={() => setAsked(false)}
                  />
                </>
              )}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>

      <div className={styles.floats}>
        <NoticeStrip planner={planner} state={state} />
        <PlacingBar planner={planner} state={state} />
      </div>
      {lift !== null && (
        <div ref={ghost} className={styles.ghost}>
          <Pebble
            name={lift.task.id}
            category={lift.task.category}
            minutes={lift.task.minutes}
            done={lift.task.done}
          />
        </div>
      )}
      <TaskDialog
        planner={planner}
        state={state}
        editing={editing.editing}
        open={editing.open}
        onClose={editing.close}
        theme={theme}
        mark={stone}
        waiting="In the pile"
      />
      <Announcer state={state} />
    </div>
  )
}

/** Vision 5, Pebbles and Jar: tasks as pebbles in a stream, and a jar that fills with focus. */
export function Pebbles() {
  return (
    <InBrowser
      fallback={
        <main className={`${styles.wait} ${theme}`}>
          <h1>Tide</h1>
          <p>Opening today</p>
        </main>
      }
    >
      <Page />
    </InBrowser>
  )
}
