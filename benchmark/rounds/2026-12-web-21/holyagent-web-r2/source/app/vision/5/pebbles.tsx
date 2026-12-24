"use client"

import {
  IconBottle,
  IconChartBar,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlus,
  IconRipple,
  IconStack2,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { useTaskActions } from "../../planner/actions"
import { type Category, categoryLabel, type Task } from "../../planner/data"
import { useTaskDrag } from "../../planner/drag"
import { CATEGORY_ICONS } from "../../planner/icons"
import { useSettle } from "../../planner/motion"
import { Notices, PlacingBar, TaskEditor, useView } from "../../planner/parts"
import { PlannerProvider, usePlanner } from "../../planner/planner"
import { canStart, secondsLeft } from "../../planner/state"
import {
  DAY_END,
  formatClock,
  formatDuration,
  formatSpan,
  month,
  weekday,
} from "../../planner/time"
import { Jar } from "./jar"
import { heightOf, kindClass, Pebble, SPRING, useRoll, widthOf } from "./pebble"
import { Stream } from "./stream"
import { Week } from "./week"

import styles from "./pebbles.module.css"

const VIEWS = ["pile", "stream", "jar", "week"] as const
type View = (typeof VIEWS)[number]

const TABS = [
  { view: "pile", label: "Pile", icon: IconStack2 },
  { view: "stream", label: "Stream", icon: IconRipple },
  { view: "jar", label: "Jar", icon: IconBottle },
  { view: "week", label: "Week", icon: IconChartBar },
] as const

const mark = (category: Category) => {
  const Icon = CATEGORY_ICONS[category]
  return (
    <span className={`${styles["dot"]} ${kindClass(category)}`} aria-hidden="true">
      <Icon size={16} stroke={2.25} />
    </span>
  )
}

type TaskDrag = ReturnType<typeof useTaskDrag>

function TrayPebble({ task, taskDrag }: { readonly task: Task; readonly taskDrag: TaskDrag }) {
  const { select, selectedId } = usePlanner()
  const ref = useRef<HTMLLIElement>(null)
  useSettle(ref, task.id, task.start, SPRING)
  useRoll(ref)
  return (
    <li
      ref={ref}
      className={styles["trayItem"]}
      data-task={task.id}
      data-done={task.done || undefined}
      data-chosen={selectedId === task.id || undefined}
      data-lifted={taskDrag.drag?.task.id === task.id || undefined}
      onPointerDown={taskDrag.onPointerDown(task)}
    >
      <button type="button" aria-pressed={selectedId === task.id} onClick={() => select(task.id)}>
        <Pebble
          seed={task.id}
          category={task.category}
          width={widthOf(task.duration)}
          height={heightOf(task.duration)}
          done={task.done}
        />
        <span className={styles["label"]}>
          <span className={styles["labelTitle"]}>{task.title}</span>
          <span className={styles["labelTime"]}>
            {task.done ? "Done" : formatDuration(task.duration)}
            <span className="sr-only">, {categoryLabel(task.category)}</span>
          </span>
        </span>
      </button>
    </li>
  )
}

/** What can be done with the chosen pebble, always in the same place. */
function Dock() {
  const { selected } = usePlanner()
  const actions = useTaskActions(selected, { shelf: "To pile" })
  return (
    <section className={styles["dock"]} aria-label="Chosen pebble">
      {selected === undefined ? (
        <p className={styles["quiet"]}>Choose a pebble to start, move or change it.</p>
      ) : (
        <>
          <p className={styles["dockTitle"]}>
            {selected.title}{" "}
            <span>
              {selected.start === null
                ? formatDuration(selected.duration)
                : formatSpan(selected.start, selected.duration)}
            </span>
          </p>
          <ul>
            {actions.map(({ key, label, icon: Icon, run, disabled }) => (
              <li key={key}>
                <button type="button" onClick={run} disabled={disabled}>
                  <Icon size={20} stroke={2} aria-hidden="true" />
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

function App() {
  const planner = usePlanner()
  const { dayStart, date, waiting, today, placing, focusTask, running } = planner
  const [chosen, setView] = useView(VIEWS, "stream")
  /** Which way the last change of view went, so the new one slides in from that side. */
  const [side, setSide] = useState(1)
  const isPlacing = placing !== null
  const view = isPlacing ? "stream" : chosen
  const scroller = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLElement>(null)

  const show = (next: View) => {
    planner.leavePlacing()
    setSide(VIEWS.indexOf(next) < VIEWS.indexOf(view) ? -1 : 1)
    setView(next)
  }

  useEffect(() => {
    if (isPlacing) setView("stream")
    // Only the start of placing brings the stream up, and it stays for the placed pebble.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [isPlacing])

  const taskDrag = useTaskDrag({
    minuteAt: (x, y) => {
      const frame = scroller.current?.getBoundingClientRect()
      const box = canvas.current?.getBoundingClientRect()
      if (frame === undefined || box === undefined || box.height === 0) return null
      if (x < frame.left || x > frame.right || y < frame.top || y > frame.bottom) return null
      return dayStart + ((y - box.top) / box.height) * (DAY_END - dayStart)
    },
    shelf: tray,
    scroller,
    reach: 30,
    copy: ({ duration }) => ({ width: widthOf(duration), height: heightOf(duration) }),
    // On a phone the pile gives way to the stream, so the pebble has somewhere to go.
    onLift: () => view === "pile" && show("stream"),
    back: SPRING,
  })
  const { drag } = taskDrag

  return (
    <>
      <div
        className={styles["app"]}
        data-view={view}
        style={{ "--side": `${side * 48}px` } as CSSProperties}
      >
        <header className={styles["top"]}>
          <h1>
            {weekday(date)}
            <span>
              {date.getDate()} {month(date)}
            </span>
          </h1>
          <p className={styles["summary"]}>
            <strong>
              {today.done} of {today.tasks.length}
            </strong>{" "}
            pebbles done, {formatDuration(today.focused)} focused
          </p>
          {focusTask !== undefined && canStart(focusTask) && (
            <button
              type="button"
              className={styles["mini"]}
              data-live={running || undefined}
              onClick={() => (running ? planner.pause() : planner.start(focusTask.id))}
            >
              {running ? (
                <IconPlayerPauseFilled size={16} aria-hidden="true" />
              ) : (
                <IconPlayerPlayFilled size={16} aria-hidden="true" />
              )}
              <span className="sr-only">{running ? "Pause focus" : "Start focus"}</span>{" "}
              {formatClock(secondsLeft(focusTask))}
            </button>
          )}
          <button type="button" className={styles["add"]} onClick={() => planner.edit(null)}>
            <IconPlus size={20} stroke={2.5} aria-hidden="true" />
            Add task
          </button>
        </header>

        <main className={styles["main"]}>
          <section ref={tray} className={styles["tray"]} aria-labelledby="pebbles-pile">
            <header className={styles["panelHead"]}>
              <h2 id="pebbles-pile" tabIndex={-1} data-after-remove="">
                Pile
              </h2>
              <span className={styles["quiet"]}>
                {waiting.filter(({ done }) => !done).length} waiting
              </span>
            </header>
            {waiting.length === 0 ? (
              <p className={styles["quiet"]}>
                The tray is empty. Add a task, or bring a pebble back from the stream.
              </p>
            ) : (
              <ul>
                {waiting.map((task) => (
                  <TrayPebble key={task.id} task={task} taskDrag={taskDrag} />
                ))}
              </ul>
            )}
          </section>

          <section className={styles["stream"]} aria-labelledby="pebbles-stream">
            <Stream
              scroller={scroller}
              canvas={canvas}
              taskDrag={taskDrag}
              shown={view === "stream"}
            />
          </section>

          <div className={styles["dockBox"]}>
            {placing === null ? <Dock /> : <PlacingBar styles={styles} />}
          </div>

          <section className={styles["jarPanel"]} aria-labelledby="pebbles-jar">
            <Jar />
          </section>

          <section className={styles["week"]} aria-labelledby="pebbles-week">
            <Week />
          </section>
        </main>

        <nav className={styles["tabs"]} aria-label="Views">
          {TABS.map(({ view: name, label, icon: Icon }) => (
            <button
              key={name}
              type="button"
              aria-current={view === name || undefined}
              onClick={() => show(name)}
            >
              <Icon size={24} stroke={2} aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav>
      </div>

      {drag !== null && (
        <div ref={taskDrag.layerRef} className={styles["layer"]} aria-hidden="true">
          <Pebble
            seed={drag.task.id}
            category={drag.task.category}
            width={widthOf(drag.task.duration)}
            height={heightOf(drag.task.duration)}
          />
          <span className={styles["label"]}>
            <span className={styles["labelTitle"]}>{drag.task.title}</span>
          </span>
        </div>
      )}
      <TaskEditor styles={styles} mark={mark} />
      <Notices styles={styles} />
    </>
  )
}

/** Vision 5: tasks as pebbles in a stream, and focus as a jar that fills with water. */
export function Pebbles() {
  return (
    <PlannerProvider className={styles["theme"]}>
      <App />
    </PlannerProvider>
  )
}
