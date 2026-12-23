"use client"

import {
  type Icon,
  IconBottle,
  IconCalendarWeek,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlus,
  IconRipple,
  IconStack2,
} from "@tabler/icons-react"
import { type RefObject, useLayoutEffect, useRef, useState } from "react"

import { CategoryIcon } from "../../../tide/category-icon"
import { changeView, prefersStill } from "../../../tide/change-view"
import { categoryName, TODAY } from "../../../tide/data"
import { Notices } from "../../../tide/notices"
import { type Planner, usePlanner } from "../../../tide/planner"
import { TaskEditor } from "../../../tide/task-editor"
import { countdown, DAY_END, DAY_START, duration } from "../../../tide/time"
import { useTaskDrag } from "../../../tide/use-task-drag"
import { Jar } from "./jar"
import { Pebble } from "./pebble"
import { Stream } from "./stream"
import { WeekStacks } from "./week-stacks"

import styles from "./pebbles.module.css"

type Drag = ReturnType<typeof useTaskDrag>
type Pane = "pile" | "stream" | "jar" | "week"

const PANES: ReadonlyArray<{ readonly id: Pane; readonly name: string; readonly icon: Icon }> = [
  { id: "pile", name: "Pile", icon: IconStack2 },
  { id: "stream", name: "Stream", icon: IconRipple },
  { id: "jar", name: "Jar", icon: IconBottle },
  { id: "week", name: "Week", icon: IconCalendarWeek },
]

/** Whether the four parts are separate views; the style sheet changes at the same width. */
const isNarrow = () => window.matchMedia("(max-width: 719px)").matches

/** Vision 5: tasks are pebbles, the day is a stream and focus fills a jar. */
export function Pebbles() {
  const planner = usePlanner()
  const [pane, setPane] = useState<Pane>("stream")
  const bed = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLElement>(null)
  const { totals, timerTask, running } = planner

  const drag = useTaskDrag({
    planner,
    home: tray,
    scroller,
    // The stream has to be there before the pebble can be set down in it.
    onLift: () => setPane("stream"),
    locate: (x, y) => {
      const rect = bed.current?.getBoundingClientRect()
      const seen = scroller.current?.getBoundingClientRect()
      if (rect === undefined || seen === undefined || seen.width === 0) return null
      if (x < seen.left || x > seen.right || y < seen.top || y > seen.bottom) return null
      return DAY_START + ((y - rect.top) / rect.height) * (DAY_END - DAY_START)
    },
  })

  /** Slides to a view on a narrow screen, where only one shows, and does `also` as it arrives. */
  const show = (next: Pane, also?: () => void) => {
    if (next === pane || !isNarrow()) {
      setPane(next)
      also?.()
      return
    }
    const order = PANES.map(({ id }) => id)
    changeView(
      () => {
        setPane(next)
        also?.()
      },
      order.indexOf(next) > order.indexOf(pane) ? "forward" : "back",
    )
  }

  return (
    <div className={styles.page} data-vision="5" data-pane-open={pane}>
      <header className={styles.head}>
        <h1>
          {TODAY.weekday} <span>{`${TODAY.day} ${TODAY.month}`}</span>
        </h1>
        {timerTask === undefined ? null : (
          <button
            type="button"
            className={styles.headTimer}
            onClick={() => (running ? planner.pause() : planner.start(timerTask.id))}
          >
            {running ? (
              <IconPlayerPauseFilled size={16} aria-hidden="true" />
            ) : (
              <IconPlayerPlayFilled size={16} aria-hidden="true" />
            )}
            <span className="unseen">{running ? "Pause " : "Resume "}</span>
            {countdown(timerTask.minutes - timerTask.focused)}
          </button>
        )}
        <p>
          {totals.done} of {totals.tasks} done
          <span>
            {duration(totals.focused)} of {duration(totals.planned)} focused
          </span>
        </p>
      </header>

      <main className={styles.views}>
        <Tray
          planner={planner}
          drag={drag}
          home={tray}
          onSchedule={(id) => show("stream", () => planner.beginPlacing(id))}
        />
        <Stream planner={planner} drag={drag} bed={bed} scroller={scroller} />
        <Jar planner={planner} />
        <WeekStacks />
      </main>

      <nav className={styles.bar} aria-label="Views">
        {PANES.map(({ id, name, icon: Shape }) => (
          <button
            key={id}
            type="button"
            aria-current={pane === id ? "true" : undefined}
            onClick={() => show(id)}
          >
            <Shape size={22} stroke={2} aria-hidden="true" />
            {id === "jar" && timerTask !== undefined ? (
              <span>
                <span className="unseen">Jar, </span>
                {countdown(timerTask.minutes - timerTask.focused)}
              </span>
            ) : (
              name
            )}
          </button>
        ))}
      </nav>

      {drag.task === undefined ? null : (
        <div className={styles.ghost} ref={drag.ghost} aria-hidden="true">
          <div>
            <Pebble
              id={drag.task.id}
              category={drag.task.category}
              minutes={drag.task.minutes}
              done={drag.task.done}
            />
            {/* Over the stream the outline says it, and this would lie on top of it. */}
            {planner.preview === null ? (
              <span className={styles.tag}>
                <strong>{drag.task.title}</strong>
                <span>{drag.overHome ? "Back to the pile" : duration(drag.task.minutes)}</span>
              </span>
            ) : null}
          </div>
        </div>
      )}
      <TaskEditor
        planner={planner}
        styles={styles}
        mark={(category) => (
          <i className={styles.mark} data-category={category}>
            <CategoryIcon category={category} size={14} stroke={2.25} />
          </i>
        )}
        size={(minutes, category) => (
          <Pebble id="new" category={category} minutes={minutes} scale={0.8} />
        )}
      />
      <Notices planner={planner} styles={styles} />
    </div>
  )
}

/** Moves the pebbles that stay to where they now lie, instead of having them jump there. */
const useSettling = (list: RefObject<HTMLUListElement | null>, order: string) => {
  const lay = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const next = new Map<string, number>()
    for (const child of list.current?.children ?? []) {
      if (!(child instanceof HTMLElement)) continue
      const id = child.dataset["pebble"] ?? ""
      const before = lay.current.get(id)
      next.set(id, child.offsetTop)
      if (before !== undefined && before !== child.offsetTop && !prefersStill())
        child.animate(
          [{ transform: `translateY(${before - child.offsetTop}px)` }, { transform: "none" }],
          { duration: 480, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
        )
    }
    lay.current = next
  }, [list, order])
}

function Tray({
  planner,
  drag,
  home,
  onSchedule,
}: {
  readonly planner: Planner
  readonly drag: Drag
  readonly home: RefObject<HTMLElement | null>
  readonly onSchedule: (id: string) => void
}) {
  const { waiting } = planner
  const list = useRef<HTMLUListElement>(null)
  useSettling(list, waiting.map(({ id }) => id).join())
  return (
    <section
      ref={home}
      className={styles.trayPanel}
      data-pane="pile"
      data-target={drag.overHome ? "" : undefined}
      aria-labelledby="pile-title"
    >
      <div className={styles.panelHead}>
        <h2 id="pile-title" tabIndex={-1} data-fallback="">
          The pile
        </h2>
        <button type="button" className={styles.small} onClick={planner.add}>
          <IconPlus size={16} stroke={3} aria-hidden="true" />
          Add task
        </button>
      </div>
      {waiting.length === 0 ? (
        <p className={styles.trayEmpty}>
          The tray is empty: every pebble is in the stream. Add another, or drag one back here.
        </p>
      ) : (
        <ul className={styles.tray} ref={list}>
          {waiting.map((task) => (
            <li
              key={task.id}
              className={styles.waiting}
              data-pebble={task.id}
              data-held={drag.task?.id === task.id ? "" : undefined}
              data-selected={planner.selectedId === task.id ? "" : undefined}
              onPointerDown={(event) => drag.grab(event, task)}
            >
              <span
                className={styles.grip}
                data-grip=""
                onPointerDown={(event) => {
                  event.stopPropagation()
                  drag.grab(event, task)
                }}
              >
                <Pebble
                  id={task.id}
                  category={task.category}
                  minutes={task.minutes}
                  done={task.done}
                />
              </span>
              <div className={styles.waitingCard}>
                <button
                  type="button"
                  className={styles.waitingName}
                  data-task={task.id}
                  aria-pressed={planner.selectedId === task.id}
                  onClick={() => planner.select(task.id)}
                >
                  {task.title}
                  <span className="unseen">
                    , {categoryName(task.category)}
                    {task.done ? ", done" : ""}
                  </span>
                </button>
                <span>{duration(task.minutes)}</span>
                <button
                  type="button"
                  className={styles.schedule}
                  aria-label={`Schedule ${task.title}`}
                  onClick={() => onSchedule(task.id)}
                >
                  Schedule
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
