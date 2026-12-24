"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCircles, IconClockHour10, IconPlus } from "@tabler/icons-react"
import localFont from "next/font/local"
import { type ReactNode, useRef } from "react"

import { CategoryIcon } from "../../../components/category-icon"
import {
  Announcer,
  DoneBox,
  FocusControls,
  Grip,
  InBrowser,
  NoticeStrip,
  PlacingBar,
  TaskActions,
  TaskFacts,
} from "../../../components/parts"
import { TaskDialog, useEditing } from "../../../components/task-dialog"
import { type Lift, useDrag } from "../../../lib/drag"
import { type Category, CATEGORY_NAMES, type Task } from "../../../lib/example-data"
import { useFlip } from "../../../lib/motion"
import {
  agendaOf,
  type PlannerState,
  secondsLeft,
  useNow,
  usePlanner,
  useView,
  waitingOf,
} from "../../../lib/planner"
import { clock, countdown, dateParts, duration, minuteOf, span } from "../../../lib/time"
import { Dial, minuteOnDial, useTurn } from "./dial"
import { Moons } from "./moons"

import styles from "./nocturne.module.css"

const geometric = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-geometric",
})
const theme = `${styles["theme"] ?? ""} ${geometric.variable}`

const gem = (category: Category): ReactNode => (
  <span className={styles.gem} data-category={category}>
    <CategoryIcon category={category} size={16} />
  </span>
)

/** The middle of the ring says what is happening: time left, or where a task would land. */
function Readout({
  state,
  lift,
  focus,
}: {
  readonly state: PlannerState
  readonly lift: Lift | null
  readonly focus: Task | undefined
}) {
  const now = useNow(250)
  const placing = state.tasks.find(({ id }) => id === state.placing?.id)
  const held = lift?.task ?? placing
  const start = lift === null ? (state.placing?.start ?? null) : lift.start

  if (held !== undefined)
    return (
      <div className={styles.readout} data-refused={lift?.blocked != null || undefined}>
        <p className={styles.about}>{held.title}</p>
        <p className={styles.numerals}>{start === null ? "--:--" : clock(start)}</p>
        <p className={styles.under}>
          {lift?.blocked != null
            ? `Taken by ${lift.blocked.title}`
            : lift?.home === true
              ? "Back to unscheduled"
              : start === null
                ? "Take it to an hour on the ring"
                : `lands here, until ${clock(start + held.minutes)}`}
        </p>
      </div>
    )
  if (focus === undefined)
    return (
      <div className={styles.readout}>
        <p className={styles.about}>Now</p>
        <p className={styles.numerals}>{clock(Math.floor(minuteOf(now)))}</p>
        <p className={styles.under}>Pick a task to focus on</p>
      </div>
    )
  const text = countdown(secondsLeft(focus, state.timer, now))
  const active = state.timer.id === focus.id
  return (
    <div className={styles.readout}>
      <p className={styles.about}>{focus.title}</p>
      <p className={styles.numerals} data-long={text.length > 5 || undefined} role="timer">
        {text}
      </p>
      <p className={styles.under}>
        left of {duration(focus.minutes)}
        {active && state.timer.since === null ? ", paused" : ""}
      </p>
    </div>
  )
}

function Page() {
  const { planner, state } = usePlanner()
  const editing = useEditing()
  const [list, setList] = useView<"agenda" | "waiting">(state, {
    day: "agenda",
    waiting: "waiting",
    first: "waiting",
  })
  const root = useRef<HTMLDivElement>(null)
  const dial = useRef<HTMLDivElement>(null)

  useFlip(root, planner, {
    duration: 520,
    easing: "cubic-bezier(0.45, 0.05, 0.35, 1)",
    enter: { opacity: 0 },
  })

  const agenda = agendaOf(state.tasks)
  const waiting = waitingOf(state.tasks)
  const selected = state.tasks.find(({ id }) => id === state.selected)
  const focus = state.tasks.find(({ id }) => id === state.timer.id) ?? selected
  const turn = useTurn(selected)
  const date = dateParts(planner.today)

  const minuteAt = (point: { readonly x: number; readonly y: number }) => {
    const box = dial.current?.getBoundingClientRect()
    return box === undefined ? null : minuteOnDial(box, turn, point)
  }
  // On the ring a task hangs from its middle, so the hour under the pointer is the middle of it.
  const { lift, grab, ghost } = useDrag({
    planner,
    minuteAt: ({ pointer }) => minuteAt(pointer),
    center: true,
  })
  const place = (point: { readonly x: number; readonly y: number }) => {
    const minute = minuteAt(point)
    const task = state.tasks.find(({ id }) => id === state.placing?.id)
    if (minute === null || task === undefined) return
    planner.schedule(task.id, Math.round((minute - task.minutes / 2) / 15) * 15)
  }

  return (
    <div ref={root} className={`${styles.page} ${theme}`}>
      <Tabs.Root defaultValue="day" className={styles.frame}>
        <header className={styles.top}>
          <h1>
            {date.weekday}
            <span>
              {date.day} {date.month}
            </span>
          </h1>
          <Tabs.List className={styles.tabs} aria-label="View">
            <Tabs.Tab value="day">
              <IconClockHour10 aria-hidden="true" size={18} />
              Day
            </Tabs.Tab>
            <Tabs.Tab value="week">
              <IconCircles aria-hidden="true" size={18} />
              Week
            </Tabs.Tab>
          </Tabs.List>
        </header>

        <main className={styles.main}>
          <Tabs.Panel value="day" className={styles.day} tabIndex={-1} data-list={list}>
            <section className={styles.clock} aria-label="Ring of the day">
              <Dial
                state={state}
                turn={turn}
                lift={lift}
                grab={grab}
                boxRef={dial}
                onPick={planner.select}
                onPlace={place}
              >
                <div className={styles.middle}>
                  <Readout state={state} lift={lift} focus={focus} />
                </div>
              </Dial>
              <div className={styles.push}>
                {focus !== undefined && lift === null && state.placing === null && (
                  <FocusControls planner={planner} state={state} task={focus} />
                )}
              </div>
            </section>

            <ToggleGroup
              aria-label="List"
              className={styles.lists}
              value={[list]}
              onValueChange={([next]) => {
                if (next !== undefined) setList(next === "agenda" ? "agenda" : "waiting")
              }}
            >
              <Toggle value="waiting">Unscheduled {waiting.length}</Toggle>
              <Toggle value="agenda">Agenda {agenda.length}</Toggle>
            </ToggleGroup>

            <section
              className={styles.waiting}
              aria-labelledby="waiting-title"
              data-home=""
              data-over={lift?.home || undefined}
            >
              <header>
                <h2 id="waiting-title">Unscheduled</h2>
                <button type="button" data-add="" className={styles.add} onClick={editing.add}>
                  <IconPlus aria-hidden="true" size={18} />
                  Add task
                </button>
              </header>
              {waiting.length === 0 && (
                <p className={styles.empty}>Every task has its hour on the ring.</p>
              )}
              <ul>
                {waiting.map((task) => (
                  <li
                    key={task.id}
                    data-flip={task.id}
                    data-scope="waiting"
                    data-selected={task.id === state.selected || undefined}
                    data-lifted={task.id === lift?.task.id || undefined}
                    onPointerDown={grab(task)}
                  >
                    <button
                      type="button"
                      data-task={task.id}
                      className={styles.pick}
                      aria-pressed={task.id === state.selected}
                      onClick={() => planner.select(task.id)}
                    >
                      {gem(task.category)}
                      <span className={styles.words}>
                        <span className={styles.title} data-done={task.done || undefined}>
                          {task.title}
                        </span>
                        <span className={styles.quiet}>
                          {duration(task.minutes)}
                          {task.done ? ", done" : ""}
                        </span>
                      </span>
                    </button>
                    <Grip planner={planner} task={task} />
                  </li>
                ))}
              </ul>
            </section>

            <section className={styles.agenda} aria-labelledby="agenda-title">
              <header>
                <h2 id="agenda-title">Agenda</h2>
                <p className={styles.quiet}>
                  {agenda.filter(({ done }) => done).length} of {agenda.length} done
                </p>
              </header>
              {agenda.length === 0 && (
                <p className={styles.empty}>The ring is empty. Drag a task onto an hour.</p>
              )}
              <ol>
                {agenda.map((task, index) => (
                  <li
                    key={task.id}
                    data-flip={task.id}
                    data-scope="agenda"
                    data-selected={task.id === state.selected || undefined}
                    data-lifted={task.id === lift?.task.id || undefined}
                    onPointerDown={grab(task)}
                  >
                    <DoneBox planner={planner} task={task} />
                    <button
                      type="button"
                      data-task={task.id}
                      className={styles.pick}
                      aria-pressed={task.id === state.selected}
                      onClick={() => planner.select(task.id)}
                    >
                      <span className={styles.gem} data-category={task.category}>
                        {index + 1}
                      </span>
                      <span className={styles.title} data-done={task.done || undefined}>
                        {task.title}
                      </span>
                      <TaskFacts task={task} />
                      <span className={styles.hours} aria-hidden="true">
                        {clock(task.start)}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>

            <section className={styles.details} aria-label="Selected task">
              {selected === undefined ? (
                <p className={styles.empty}>Pick a task to see what you can do with it.</p>
              ) : (
                <>
                  <h2>{selected.title}</h2>
                  <p className={styles.kindLine}>
                    {gem(selected.category)}
                    {CATEGORY_NAMES[selected.category]},{" "}
                    {selected.start === null
                      ? `${duration(selected.minutes)}, unscheduled`
                      : span(selected.start, selected.minutes)}
                  </p>
                  <TaskActions
                    planner={planner}
                    state={state}
                    task={selected}
                    onEdit={editing.edit}
                    back="Take off"
                    withFocus={selected.id !== focus?.id}
                  />
                </>
              )}
            </section>
          </Tabs.Panel>

          <Tabs.Panel value="week" className={styles.weekPanel} tabIndex={-1}>
            <Moons planner={planner} state={state} />
          </Tabs.Panel>
        </main>
      </Tabs.Root>

      <div className={styles.floats}>
        <NoticeStrip planner={planner} state={state} />
        <PlacingBar planner={planner} state={state} axis="x" />
      </div>
      {lift !== null && (
        <div ref={ghost} className={styles.ghost}>
          {gem(lift.task.category)}
          {lift.task.title}
        </div>
      )}
      <TaskDialog
        planner={planner}
        state={state}
        editing={editing.editing}
        open={editing.open}
        onClose={editing.close}
        theme={theme}
        mark={gem}
        waiting="Unscheduled"
      />
      <Announcer state={state} />
    </div>
  )
}

/** Vision 3, Nocturne: the day as a clock face seen at night. */
export function Nocturne() {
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
