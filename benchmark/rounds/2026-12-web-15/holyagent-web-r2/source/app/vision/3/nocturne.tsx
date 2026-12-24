"use client"

import { Tabs } from "@base-ui/react/tabs"
import {
  IconCalendarPlus,
  IconCheck,
  IconChecklist,
  IconCircleDotted,
  IconCircles,
  IconClockHour4,
  IconPlus,
  IconStack2,
} from "@tabler/icons-react"
import { type PointerEvent, useRef, useState } from "react"

import { CATEGORY_NAMES, type Task, TODAY } from "../../tide/data"
import { clockTime, cx, duration, spanOf } from "../../tide/format"
import { useFlip, usePlanner, useTaskDrag } from "../../tide/hooks"
import { actionsOf, IconButton, Messages, Placing, TimerControls } from "../../tide/parts"
import {
  byStart,
  focusTaskOf,
  type Planner,
  type PlannerState,
  progressOf,
  waitingOf,
} from "../../tide/planner"
import { type Editor, TaskDialog, useEditor } from "../../tide/task-dialog"
import { minuteOf } from "./geometry"
import { Kind } from "./kind"
import { Ring } from "./ring"
import { Week } from "./week"

import base from "../../tide/base.module.css"
import styles from "./nocturne.module.css"

type Part = "waiting" | "task" | "agenda"

const PARTS = [
  { id: "task", name: "Task", icon: IconClockHour4 },
  { id: "waiting", name: "Waiting", icon: IconStack2 },
  { id: "agenda", name: "Agenda", icon: IconChecklist },
] as const

const Detail = ({
  planner,
  state,
  editor,
}: {
  readonly planner: Planner
  readonly state: PlannerState
  readonly editor: Editor
}) => {
  const task = focusTaskOf(state)
  if (task === null) return <p className={styles.empty}>Every task is done. Add one to go on.</p>
  const actions = actionsOf(planner, state, task, { edit: editor.edit, shelf: "waiting" })
  return (
    <div data-kind={task.category}>
      <p className={styles.kindLine}>
        <Kind category={task.category} />
        {CATEGORY_NAMES[task.category]}
        <span>{task.start === null ? "Not scheduled" : spanOf(task.start, task.minutes)}</span>
      </p>
      <h2 className={styles.taskTitle}>{task.title}</h2>
      <div className={styles.meter} aria-hidden="true">
        <span style={{ scale: `${progressOf(task)} 1` }} />
      </div>
      <p className={styles.spentLine}>
        {duration(task.focused / 60)} focused of {duration(task.minutes)}
      </p>
      <TimerControls planner={planner} state={state} task={task} styles={styles} />
      <ul className={styles.taskActions}>
        {actions
          .filter(({ name }) => !["Mark done", "Reopen", "Start focus"].includes(name))
          .map(({ name, icon: Icon, run }) => (
            <li key={name}>
              <button type="button" onClick={run}>
                <Icon size={18} stroke={1.6} aria-hidden="true" />
                {name}
              </button>
            </li>
          ))}
      </ul>
    </div>
  )
}

const Day = ({
  planner,
  state,
  editor,
}: {
  readonly planner: Planner
  readonly state: PlannerState
  readonly editor: Editor
}) => {
  const [part, setPart] = useState<Part>("task")
  const ring = useRef<SVGSVGElement>(null)

  const shelf = useRef<HTMLElement>(null)
  useFlip(planner, state.tasks, { duration: 700, easing: "cubic-bezier(0.65, 0, 0.35, 1)" })
  const { dragged, ghost, begin } = useTaskDrag({
    planner,
    minuteAt: ({ x, y }) => {
      const face = ring.current
      if (face === null) return null
      const box = face.getBoundingClientRect()
      const turn = Number(face.dataset["turn"])
      const [dx, dy] = [x - (box.x + box.width / 2), y - (box.y + box.height / 2)]
      // The whole face takes a drop, so a task needs only the right direction, not the exact ring.
      const reach = Math.hypot(dx, dy) / (box.width / 2)
      if (reach > 1.02 || reach < 0.12) return null
      return minuteOf((Math.atan2(dx, -dy) * 180) / Math.PI - turn)
    },
    isShelf: ({ x, y }) => {
      const box = shelf.current?.getBoundingClientRect()
      return box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
    },
    onTap: (task) => planner.select(task.id),
  })
  const waiting = waitingOf(state.tasks)
  const agenda = byStart(state.tasks)
  const lifted = state.tasks.find((task) => task.id === dragged?.id)
  const drag = (event: PointerEvent<HTMLElement>, task: Task) => begin(event, task)

  return (
    <div className={styles.day} data-part={part}>
      <section ref={shelf} className={styles.waiting} aria-labelledby="n-waiting">
        <h2 id="n-waiting" className={styles.partTitle}>
          Waiting <span>{waiting.length}</span>
        </h2>
        {waiting.length === 0 ? (
          <p className={styles.empty}>Nothing is waiting. Add a task to plan more of the day.</p>
        ) : (
          <ul>
            {waiting.map((task) => (
              <li
                key={task.id}
                data-flip={task.id}
                data-kind={task.category}
                data-lifted={dragged?.id === task.id ? "" : undefined}
                data-done={task.done ? "" : undefined}
                className={styles.row}
                onPointerDown={(event) => drag(event, task)}
              >
                <button
                  type="button"
                  data-task={task.id}
                  aria-pressed={state.selected === task.id}
                  onClick={() => planner.select(task.id)}
                >
                  <Kind category={task.category} named />
                  <span>
                    <span className={styles.name}>{task.title}</span>
                    <span className={styles.when}>
                      {task.done ? "Done, " : ""}
                      {duration(task.minutes)}
                    </span>
                  </span>
                </button>
                <IconButton
                  data-nodrag=""
                  name={`Schedule ${task.title}`}
                  styles={styles}
                  onClick={() => planner.beginPlacing(task.id)}
                >
                  <IconCalendarPlus size={20} stroke={1.6} aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.face} data-drop="" aria-label="The ring of the day">
        <Ring state={state} ring={ring} begin={begin} draggedId={dragged?.id} />
        <Placing
          planner={planner}
          state={state}
          styles={styles}
          onPlaced={() => setPart((shown) => (shown === "waiting" ? "agenda" : shown))}
        />
      </section>

      <div className={styles.parts} role="toolbar" aria-label="Parts of the day">
        {PARTS.map(({ id, name, icon: Icon }) => (
          <button key={id} type="button" aria-pressed={part === id} onClick={() => setPart(id)}>
            <Icon size={20} stroke={1.6} aria-hidden="true" />
            {name}
          </button>
        ))}
      </div>

      <section className={styles.detail} aria-label="Selected task">
        <Detail planner={planner} state={state} editor={editor} />
      </section>

      <section className={styles.agenda} aria-labelledby="n-agenda">
        <h2 id="n-agenda" className={styles.partTitle}>
          Agenda <span>{agenda.length}</span>
        </h2>
        {agenda.length === 0 ? (
          <p className={styles.empty}>The ring is empty. Drag a waiting task onto it.</p>
        ) : (
          <ol>
            {agenda.map((task, index) => (
              <li
                key={task.id}
                data-flip={task.id}
                data-kind={task.category}
                data-lifted={dragged?.id === task.id ? "" : undefined}
                data-done={task.done ? "" : undefined}
                className={styles.row}
                onPointerDown={(event) => drag(event, task)}
              >
                <button
                  type="button"
                  data-task={task.id}
                  aria-pressed={state.selected === task.id}
                  onClick={() => planner.select(task.id)}
                >
                  <span className={styles.number}>{index + 1}</span>
                  <span>
                    <span className={styles.name}>{task.title}</span>
                    <span className={styles.when}>
                      {clockTime(task.start)}, {CATEGORY_NAMES[task.category]}
                    </span>
                  </span>
                  {task.done && (
                    <span className={styles.check}>
                      <IconCheck size={18} aria-hidden="true" />
                      <span className={base.hidden}>Done</span>
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>

      {dragged !== null && lifted !== undefined && (
        <div
          ref={ghost}
          data-ghost={lifted.id}
          data-kind={lifted.category}
          className={cx(base.ghost, styles.ghost)}
          style={{ left: dragged.at.x + dragged.grip.x, top: dragged.at.y + dragged.grip.y }}
          aria-hidden="true"
        >
          <span>
            <Kind category={lifted.category} />
            {lifted.title}
          </span>
        </div>
      )}
    </div>
  )
}

/** The day as a clock face at night, and the week as seven small rings. */
export const Nocturne = () => {
  const { planner, state } = usePlanner()
  const editor = useEditor()
  return (
    <Tabs.Root defaultValue="day" className={cx(base.app, styles.root)}>
      <header className={styles.header}>
        <h1>
          {TODAY.weekday}{" "}
          <span>
            {TODAY.day} {TODAY.month}
          </span>
        </h1>
        <Tabs.List className={styles.views} aria-label="Views">
          <Tabs.Tab value="day">
            <IconCircleDotted size={20} stroke={1.6} aria-hidden="true" />
            Day
          </Tabs.Tab>
          <Tabs.Tab value="week">
            <IconCircles size={20} stroke={1.6} aria-hidden="true" />
            Week
          </Tabs.Tab>
          <Tabs.Indicator className={styles.indicator} />
        </Tabs.List>
        <button
          type="button"
          className={cx(base.button, styles.button, styles.primary)}
          onClick={editor.add}
        >
          <IconPlus size={20} stroke={1.8} aria-hidden="true" />
          Add task
        </button>
      </header>
      <main className={styles.main}>
        <Tabs.Panel value="day" className={styles.panel}>
          <Day planner={planner} state={state} editor={editor} />
        </Tabs.Panel>
        <Tabs.Panel value="week" className={styles.panel}>
          <Week tasks={state.tasks} />
        </Tabs.Panel>
      </main>
      <TaskDialog
        planner={planner}
        tasks={state.tasks}
        editor={editor}
        styles={styles}
        mark={(category) => <Kind category={category} />}
      />
      <Messages planner={planner} styles={styles} />
    </Tabs.Root>
  )
}
