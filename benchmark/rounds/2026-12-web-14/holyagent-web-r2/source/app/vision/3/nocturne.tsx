"use client"

import { Button } from "@base-ui/react/button"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlayerTrackNext,
  IconPlus,
} from "@tabler/icons-react"
import Link from "next/link"
import { type ReactNode, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { ActionContext, ActionMenu, type TaskAction, taskActions } from "../../tide/actions"
import { CategoryIcon } from "../../tide/category-icon"
import { categoryName, type Task } from "../../tide/data"
import { Announcer, Messages, PlacingBar, Providers } from "../../tide/parts"
import {
  reading,
  scheduled,
  subject,
  timerWords,
  todayTotals,
  waiting,
  weekOf,
} from "../../tide/state"
import { type Editing, TaskDialog } from "../../tide/task-dialog"
import { clock, length, month, span, timer, weekday } from "../../tide/time"
import { type Placer, usePlacing } from "../../tide/use-placing"
import { gliding, keepFocus, type Tide, useTide } from "../../tide/use-tide"
import { angleOf, minuteAt, Ring } from "./ring"
import { WeekRings } from "./week-rings"

import styles from "./nocturne.module.css"

const MOVES = { place: "Set on the ring", move: "Move", back: "Off the ring" }

type View = "day" | "week"
type List = "agenda" | "waiting"
type ActionsOf = (task: Task) => ReadonlyArray<TaskAction>

/** Cross-fades the page from one view to the next where the browser and the person allow it. */
const crossFade = (change: () => void) => {
  if (
    !("startViewTransition" in document) ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    change()
  else document.startViewTransition(() => flushSync(change))
}

/** Vision 3: the day as a clock face seen at night. */
export function Nocturne({ font }: { readonly font: string }) {
  return (
    <Providers fonts={font}>
      <Page font={font} />
      <Messages className={styles.messages} toastClass={styles.message} />
    </Providers>
  )
}

function Page({ font }: { readonly font: string }) {
  const tide = useTide()
  const { state, today } = tide
  const [view, setView] = useState<View>("day")
  const [list, setList] = useState<List>("agenda")
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<Editing>({ open: false })
  const dial = useRef<HTMLDivElement>(null)

  const chosen =
    state.tasks.find(({ id }) => id === selected) ?? subject({ ...state, activeId: null }, null)
  const middle = (task: Pick<Task, "start" | "minutes"> | undefined) =>
    task === undefined || task.start === null ? state.now / 60 : task.start + task.minutes / 2

  const placer: Placer = usePlacing({
    tide,
    rule: "refuse",
    locate: (x, y) => {
      const box = dial.current?.getBoundingClientRect()
      if (box === undefined || box.width === 0) return null
      const across = x - (box.left + box.width / 2)
      const down = y - (box.top + box.height / 2)
      const far = Math.hypot(across, down) / box.width
      if (far < 0.24 || far > 0.56) return null
      return minuteAt((Math.atan2(across, -down) * 180) / Math.PI - turn)
    },
    onLift: () => {
      if (dial.current !== null && dial.current.getBoundingClientRect().top < -80)
        dial.current.scrollIntoView({ block: "start", behavior: gliding() })
    },
    onPlaced: setSelected,
  })

  // The task at the top is the one being placed with the keyboard, else the selected one.
  const { current, task: placed } = placer
  const turn = -angleOf(
    placer.byKeys && placed !== undefined && current?.start !== null && current !== null
      ? middle({ start: current.start, minutes: placed.minutes })
      : middle(chosen),
  )

  const actionsOf = (task: Task) =>
    taskActions({
      tide,
      placer,
      task,
      words: MOVES,
      onEdit: (edited) => setEditing({ open: true, task: edited }),
    })
  const totals = todayTotals(state.tasks)

  return (
    <main className={`${font} ${styles.page}`}>
      <header className={styles.header}>
        <Link href="/" prefetch={false} className={styles.home} aria-label="Tide, all five visions">
          Tide
        </Link>
        <h1>
          {weekday(today)} <span>{`${today.getDate()} ${month(today)}`}</span>
        </h1>
        <ToggleGroup
          className={styles.views}
          aria-label="View"
          value={[view]}
          onValueChange={([next]: ReadonlyArray<View>) => {
            if (next !== undefined) crossFade(() => setView(next))
          }}
        >
          <Toggle value="day">Day</Toggle>
          <Toggle value="week">Week</Toggle>
        </ToggleGroup>
        <Toggle
          className={styles.quiet}
          pressed={tide.fast}
          onPressedChange={tide.setFast}
          aria-label="60× time: one minute passes each second"
        >
          <IconPlayerTrackNext size={18} aria-hidden="true" />
          60× time
        </Toggle>
      </header>

      {view === "week" ? (
        <WeekRings days={weekOf(state.tasks, today)} />
      ) : (
        <div className={styles.day} data-list={list}>
          <section className={styles.dial} aria-label="The day as a ring">
            <div ref={dial} className={styles.face}>
              <Ring
                state={state}
                placer={placer}
                selected={chosen?.id}
                turn={turn}
                onSelect={setSelected}
              />
              <Centre tide={tide} placer={placer} chosen={chosen} />
            </div>
          </section>

          <div className={styles.side}>
            <section className={styles.detail} aria-label="Selected task">
              {placer.byKeys ? (
                <PlacingBar placer={placer} className={styles.placing} verb="Put down" />
              ) : chosen === undefined ? (
                <p>The day is clear. Set a task on the ring, or add one.</p>
              ) : (
                <Detail
                  task={chosen}
                  // The middle of the ring already starts and pauses the task it shows.
                  actions={actionsOf(chosen).filter(
                    ({ id }) =>
                      id !== "focus" || (state.activeId !== null && state.activeId !== chosen.id),
                  )}
                />
              )}
            </section>
            <ToggleGroup
              className={`${styles.views} ${styles.lists}`}
              aria-label="List"
              value={[list]}
              onValueChange={([next]: ReadonlyArray<List>) => {
                if (next !== undefined) setList(next)
              }}
            >
              <Toggle value="agenda">Agenda</Toggle>
              <Toggle value="waiting">Unscheduled</Toggle>
            </ToggleGroup>
            <Agenda
              state={state}
              chosen={chosen?.id}
              placer={placer}
              actionsOf={actionsOf}
              onSelect={setSelected}
              note={`${length(Math.floor(totals.focused))} of ${length(totals.planned)} focused`}
            />
          </div>

          <Unscheduled
            tasks={waiting(state.tasks)}
            placer={placer}
            actionsOf={actionsOf}
            onAdd={() => setEditing({ open: true })}
          />
        </div>
      )}

      <div ref={placer.ghost} className={styles.ghost} hidden={!placer.dragging} aria-hidden="true">
        {placed === undefined ? null : (
          <p data-category={placed.category}>
            <CategoryIcon category={placed.category} />
            {placed.title}
          </p>
        )}
      </div>
      <TaskDialog
        key={`${editing.task?.id ?? "new"}-${editing.open}`}
        editing={editing}
        onClose={() => setEditing({ ...editing, open: false })}
        tide={tide}
        classes={styles}
        mark={(category) => <CategoryIcon category={category} />}
      />
      <Announcer placer={placer} timer={timerWords(state)} />
    </main>
  )
}

/** The readout: where a task would land, else the timer. Its controls sit right under it. */
function Centre({
  tide,
  placer,
  chosen,
}: {
  readonly tide: Tide
  readonly placer: Placer
  readonly chosen: Task | undefined
}) {
  const { state } = tide
  const { current, task: placed } = placer
  const task = state.tasks.find(({ id }) => id === state.activeId) ?? chosen

  const readout = (above: string, large: string, below: ReactNode, warn = false) => (
    <>
      <p className={styles.above}>{above}</p>
      <p
        className={styles.readout}
        data-warn={warn || undefined}
        data-long={large.length > 5 || undefined}
      >
        {large}
      </p>
      <p className={styles.below}>{below}</p>
    </>
  )

  if (current !== null && placed !== undefined)
    return (
      <div className={styles.centre} aria-hidden="true">
        {current.back
          ? readout("Let go to take off", length(placed.minutes), "It waits in the list again")
          : current.start === null
            ? readout("Bring it to the ring", length(placed.minutes), placed.title)
            : readout(
                current.clash === null ? "Would land at" : "Does not fit at",
                clock(current.start),
                current.clash ?? `to ${clock(current.start + placed.minutes)}`,
                current.clash !== null,
              )}
      </div>
    )

  if (task === undefined)
    return (
      <div className={styles.centre}>
        {readout("Now", clock(state.now / 60), "Nothing left to focus on")}
      </div>
    )

  const active = task.id === state.activeId
  const running = active && state.running
  const { left, over } = reading(task)
  return (
    <div className={styles.centre}>
      {readout(
        over ? "Past the plan" : running ? "Left" : active ? "Paused with" : "Ready, with",
        timer(left),
        <>
          {task.title}
          <span>
            Now {clock(state.now / 60)}
            {running && !over ? `, ends about ${clock(state.now / 60 + left / 60)}` : ""}
          </span>
        </>,
      )}
      <div className={styles.run}>
        <Button
          className={styles.primary}
          data-run=""
          onClick={() => (running ? tide.pause() : tide.start(task.id))}
        >
          {running ? (
            <IconPlayerPauseFilled size={18} aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled size={18} aria-hidden="true" />
          )}
          {running ? "Pause" : active ? "Resume" : "Start"}
        </Button>
        {active ? (
          <Button
            className={styles.secondary}
            onClick={() => {
              tide.stop()
              keepFocus("[data-run]")
            }}
          >
            <IconPlayerStopFilled size={18} aria-hidden="true" />
            Stop
          </Button>
        ) : null}
      </div>
    </div>
  )
}

function Detail({
  task,
  actions,
}: {
  readonly task: Task
  readonly actions: ReadonlyArray<TaskAction>
}) {
  return (
    <>
      <div className={styles.what} data-category={task.category}>
        <CategoryIcon category={task.category} size={24} />
        <h2>{task.title}</h2>
        <p>
          {categoryName(task.category)},{" "}
          {task.start === null ? length(task.minutes) : span(task.start, task.minutes)}
          {task.done ? ", done" : ""}
        </p>
      </div>
      <ul className={styles.actions} aria-label={`Actions for ${task.title}`}>
        {actions.map(({ id, label, Icon, run }) => (
          <li key={id}>
            <Button onClick={run}>
              <Icon size={18} stroke={1.75} aria-hidden="true" />
              {label}
            </Button>
          </li>
        ))}
      </ul>
    </>
  )
}

function Agenda({
  state,
  chosen,
  placer,
  actionsOf,
  onSelect,
  note,
}: {
  readonly state: Tide["state"]
  readonly chosen: string | undefined
  readonly placer: Placer
  readonly actionsOf: ActionsOf
  readonly onSelect: (id: string) => void
  readonly note: string
}) {
  const tasks = scheduled(state.tasks)
  const next = tasks.find(({ start }) => start > state.now / 60)
  return (
    <section className={styles.agenda} aria-labelledby="agenda-title">
      <div className={styles.head}>
        <h2 id="agenda-title">Agenda</h2>
        <p>{note}</p>
      </div>
      <ol>
        {tasks.map((task) => (
          <ActionContext key={task.id} actions={actionsOf(task)} classes={styles}>
            <li
              data-category={task.category}
              data-done={task.done || undefined}
              data-next={task.id === next?.id ? `Now ${clock(state.now / 60)}` : undefined}
              onPointerDown={placer.grab(task)}
            >
              <button
                type="button"
                className={styles.row}
                data-task={task.id}
                aria-pressed={task.id === chosen}
                onClick={() => onSelect(task.id)}
              >
                <time>{clock(task.start)}</time>
                {task.done ? (
                  <IconCheck size={20} aria-hidden="true" />
                ) : (
                  <CategoryIcon category={task.category} size={20} />
                )}
                <span>{task.title}</span>
                <small>
                  {task.id === state.activeId
                    ? state.running
                      ? "In focus"
                      : "Paused"
                    : length(task.minutes)}
                  <span className="sr-only">
                    , {categoryName(task.category)}
                    {task.done ? ", done" : ""}
                  </span>
                </small>
              </button>
            </li>
          </ActionContext>
        ))}
      </ol>
    </section>
  )
}

function Unscheduled({
  tasks,
  placer,
  actionsOf,
  onAdd,
}: {
  readonly tasks: ReadonlyArray<Task>
  readonly placer: Placer
  readonly actionsOf: ActionsOf
  readonly onAdd: () => void
}) {
  return (
    <section
      className={styles.waiting}
      aria-labelledby="waiting-title"
      data-waiting=""
      data-back={placer.current?.back || undefined}
    >
      <div className={styles.head}>
        <h2 id="waiting-title">Unscheduled</h2>
        <Button className={styles.quiet} onClick={onAdd} data-fallback="">
          <IconPlus size={18} aria-hidden="true" />
          Add
          <span className="sr-only"> a task</span>
        </Button>
      </div>
      {tasks.length === 0 ? (
        <p className={styles.empty}>Everything has its hour. Drag a task here to take it off.</p>
      ) : (
        <ul>
          {tasks.map((task) => (
            <ActionContext key={task.id} actions={actionsOf(task)} classes={styles}>
              <li
                data-category={task.category}
                data-done={task.done || undefined}
                data-lifted={placer.current?.id === task.id || undefined}
                onPointerDown={task.done ? undefined : placer.grab(task)}
              >
                <button
                  type="button"
                  className={styles.wait}
                  data-task={task.id}
                  disabled={task.done}
                  onClick={() => placer.begin(task)}
                >
                  {task.done ? (
                    <IconCheck size={20} aria-hidden="true" />
                  ) : (
                    <CategoryIcon category={task.category} size={20} />
                  )}
                  <span>{task.title}</span>
                  <small>
                    {categoryName(task.category)}, {length(task.minutes)}
                    {task.done ? ", done" : ""}
                  </small>
                </button>
                <ActionMenu
                  task={task}
                  actions={actionsOf(task)}
                  classes={styles}
                  className={styles.more}
                />
              </li>
            </ActionContext>
          ))}
        </ul>
      )}
    </section>
  )
}
