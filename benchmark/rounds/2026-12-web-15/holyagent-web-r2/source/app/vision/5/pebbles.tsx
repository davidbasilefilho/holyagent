"use client"

import { ScrollArea } from "@base-ui/react/scroll-area"
import {
  IconBottle,
  IconCircles,
  IconCurrentLocation,
  IconPlus,
  IconRipple,
  IconStack2,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { CATEGORY_NAMES, DAY_END, DAY_START, type Task, TODAY } from "../../tide/data"
import { cx, duration, spanOf, timer } from "../../tide/format"
import { prefersStill, useFlip, usePlanner, usePreviewInView, useTaskDrag } from "../../tide/hooks"
import { actionsOf, Messages, Placing, TimerControls } from "../../tide/parts"
import { focusTaskOf, remainingOf, waitingOf } from "../../tide/planner"
import { TaskDialog, useEditor } from "../../tide/task-dialog"
import { WithActions } from "../../tide/with-actions"
import { Jar } from "./jar"
import { Mark, Pebble, sizeOf } from "./pebble"
import { Stream } from "./stream"
import { Week } from "./week"

import base from "../../tide/base.module.css"
import styles from "./pebbles.module.css"

const VIEWS = [
  { id: "pebbles", name: "Pebbles", icon: IconCircles },
  { id: "stream", name: "Stream", icon: IconRipple },
  { id: "jar", name: "Jar", icon: IconBottle },
  { id: "week", name: "Week", icon: IconStack2 },
] as const

type View = (typeof VIEWS)[number]["id"]

/** A soft spring that goes a little past its place and settles. */
const SPRING =
  "linear(0, 0.21 6%, 0.62 14%, 0.9 21%, 1.04 28%, 1.09 34%, 1.08 41%, 1.03 52%, 0.99 64%, 0.995 78%, 1)"

/** Tasks as pebbles: a tray of them, the stream of the day, a jar that fills, and the week. */
export const Pebbles = () => {
  const { planner, state } = usePlanner()
  const editor = useEditor()
  const [view, setView] = useState<View>("stream")
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLElement>(null)
  useFlip(planner, state.tasks, { duration: 760, easing: SPRING })
  usePreviewInView(state)

  const contains = (element: HTMLElement | null, { x, y }: { x: number; y: number }) => {
    const box = element?.getBoundingClientRect()
    return box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
  }
  const { dragged, ghost, begin } = useTaskDrag({
    planner,
    scroller,
    minuteAt: (point) => {
      const box = track.current?.getBoundingClientRect()
      if (box === undefined || !contains(scroller.current, point)) return null
      return DAY_START + ((point.y - box.top) / box.height) * (DAY_END - DAY_START)
    },
    isShelf: (point) => contains(tray.current, point),
    onBegin: (task) => {
      if (task.start === null) setView("stream")
    },
  })

  const toNow = (behavior: ScrollBehavior) => {
    const area = scroller.current
    if (area === null || track.current === null) return
    const at = (planner.getState().clock - DAY_START) / (DAY_END - DAY_START)
    area.scrollTo({ top: at * track.current.offsetHeight - area.clientHeight * 0.35, behavior })
  }
  useEffect(() => {
    const area = scroller.current
    const at = (planner.getState().clock - DAY_START) / (DAY_END - DAY_START)
    area?.scrollTo({
      top: at * (track.current?.offsetHeight ?? 0) - area.clientHeight * 0.35,
      behavior: "instant",
    })
  }, [planner])

  const actions = (task: Task) =>
    actionsOf(planner, state, task, {
      edit: editor.edit,
      shelf: "the tray",
      show: (part) => setView(part === "timeline" ? "stream" : "jar"),
    })
  const waiting = waitingOf(state.tasks)
  const focus = focusTaskOf(state)
  const live = focus !== null && state.timer?.taskId === focus.id
  const lifted = state.tasks.find((task) => task.id === dragged?.id)
  const position = VIEWS.findIndex(({ id }) => id === view)

  return (
    <div className={cx(base.app, styles.root)} data-view={view}>
      <header className={styles.header}>
        <h1>
          {TODAY.weekday}{" "}
          <span>
            {TODAY.day} {TODAY.month}
          </span>
        </h1>
        <button
          type="button"
          className={cx(base.button, styles.button, styles.primary)}
          onClick={editor.add}
        >
          <IconPlus size={20} stroke={3} aria-hidden="true" />
          Add task
        </button>
      </header>

      <main className={styles.main}>
        <div className={styles.views} style={{ "--view": position } as CSSProperties}>
          <section ref={tray} className={styles.panel} data-part="pebbles" aria-labelledby="b-tray">
            <div className={styles.head}>
              <h2 id="b-tray">Pebbles</h2>
              <span>{waiting.length} waiting</span>
            </div>
            <div className={styles.scroll}>
              {waiting.length === 0 ? (
                <p className={styles.empty}>The tray is empty. Add a task to drop a pebble in.</p>
              ) : (
                <ul className={styles.tray}>
                  {waiting.map((task) => (
                    <li
                      key={task.id}
                      data-flip={task.id}
                      data-lifted={dragged?.id === task.id ? "" : undefined}
                      data-done={task.done ? "" : undefined}
                      onPointerDown={(event) => begin(event, task)}
                    >
                      <WithActions
                        task={task}
                        actions={actions(task)}
                        styles={styles}
                        className={styles.item}
                        onOpen={() => planner.select(task.id)}
                      >
                        <Pebble
                          id={task.id}
                          category={task.category}
                          minutes={task.minutes}
                          done={task.done}
                        />
                        <span className={styles.card}>
                          <span className={styles.name}>{task.title}</span>
                          <span className={styles.meta}>
                            {duration(task.minutes)}
                            <span className={base.hidden}>
                              , {CATEGORY_NAMES[task.category]}
                              {task.done ? ", done" : ""}
                            </span>
                          </span>
                        </span>
                      </WithActions>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className={styles.panel} data-part="stream" aria-labelledby="b-stream">
            <div className={styles.head}>
              <h2 id="b-stream">Today</h2>
              <button
                type="button"
                className={styles.jump}
                onClick={() => toNow(prefersStill() ? "instant" : "smooth")}
              >
                <IconCurrentLocation size={20} stroke={2} aria-hidden="true" />
                Now
              </button>
            </div>
            <div ref={scroller} data-drop="" className={styles.scroll}>
              <div ref={track} className={styles.stream}>
                <Stream
                  planner={planner}
                  state={state}
                  actions={actions}
                  begin={begin}
                  draggedId={dragged?.id}
                />
              </div>
            </div>
            <Placing planner={planner} state={state} styles={styles} />
          </section>

          <section className={styles.panel} data-part="jar" aria-labelledby="b-jar">
            <div className={styles.head}>
              <h2 id="b-jar">Jar</h2>
              <span>{live ? (state.timer?.running === true ? "Filling" : "Paused") : "Ready"}</span>
            </div>
            {focus === null ? (
              <p className={styles.empty}>Every task is done. Add one to fill the jar.</p>
            ) : (
              <div className={styles.jarBody}>
                <Jar task={focus} live={live} running={live && state.timer?.running === true} />
                <div className={styles.jarWords}>
                  <p className={styles.numerals} role="timer" aria-label="Time left">
                    {timer(remainingOf(focus))}
                  </p>
                  <p className={styles.jarName}>{focus.title}</p>
                  <p className={styles.meta}>
                    {focus.start === null ? "In the tray" : spanOf(focus.start, focus.minutes)},{" "}
                    {duration(focus.focused / 60)} done
                  </p>
                </div>
                <TimerControls planner={planner} state={state} task={focus} styles={styles} />
              </div>
            )}
          </section>

          <section className={styles.panel} data-part="week" aria-labelledby="b-week">
            <div className={styles.head}>
              <h2 id="b-week">Week</h2>
              <span>8 to 14 May</span>
            </div>
            <ScrollArea.Root className={styles.weekArea}>
              <ScrollArea.Viewport className={styles.weekView}>
                <Week tasks={state.tasks} />
              </ScrollArea.Viewport>
              <ScrollArea.Scrollbar className={styles.scrollbar}>
                <ScrollArea.Thumb className={styles.thumb} />
              </ScrollArea.Scrollbar>
            </ScrollArea.Root>
          </section>
        </div>
      </main>

      <nav aria-label="Views" className={styles.nav}>
        {VIEWS.map(({ id, name, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            onClick={() => setView(id)}
          >
            <Icon size={24} stroke={2} aria-hidden="true" />
            {id === "jar" && live ? (
              <>
                <span className={base.hidden}>Jar</span>
                <span>{timer(remainingOf(focus))}</span>
              </>
            ) : (
              name
            )}
          </button>
        ))}
      </nav>

      {dragged !== null && lifted !== undefined && (
        <div
          ref={ghost}
          data-ghost={lifted.id}
          className={cx(base.ghost, styles.ghost)}
          style={{
            left: dragged.at.x + dragged.grip.x - sizeOf(lifted.minutes) / 2,
            top: dragged.at.y + dragged.grip.y - sizeOf(lifted.minutes) / 2,
          }}
          aria-hidden="true"
        >
          <Pebble id={lifted.id} category={lifted.category} minutes={lifted.minutes} />
        </div>
      )}

      <TaskDialog
        planner={planner}
        tasks={state.tasks}
        editor={editor}
        styles={styles}
        mark={(category) => <Mark category={category} />}
      />
      <Messages planner={planner} styles={styles} />
    </div>
  )
}
