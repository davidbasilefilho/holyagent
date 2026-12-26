"use client"

import { Button } from "@base-ui/react/button"
import { Progress } from "@base-ui/react/progress"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCalendarWeek,
  IconClockPlay,
  IconInbox,
  IconLayoutList,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlayerTrackNext,
  IconPlus,
  type TablerIcon,
} from "@tabler/icons-react"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"

import { ActionContext, ActionMenu, taskActions } from "../../tide/actions"
import { categoryName, DAY_END, DAY_START, type Task } from "../../tide/data"
import { Announcer, Messages, PlacingBar, Providers } from "../../tide/parts"
import {
  reading,
  type Scheduled,
  scheduled,
  share,
  subject,
  sum,
  timerWords,
  todayTotals,
  waiting,
  weekOf,
} from "../../tide/state"
import { type Editing, TaskDialog } from "../../tide/task-dialog"
import { clock, length, month, span, timer, weekday } from "../../tide/time"
import { type Placer, usePlacing } from "../../tide/use-placing"
import { gliding, keepFocus, type Tide, useTide } from "../../tide/use-tide"
import { Square } from "./square"
import { WeekTable } from "./week-table"

import styles from "./grid.module.css"

/** Pixels for each minute of the day: a quarter of an hour still holds a line of text. */
const SCALE = 1.2
const top = (minute: number) => (minute - DAY_START) * SCALE

const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 + 1 },
  (_, index) => DAY_START + index * 60,
)

const MOVES = { place: "Place on the day", move: "Move", back: "Back to inbox" }

type View = "inbox" | "day" | "focus" | "week"

const TABS: ReadonlyArray<{ readonly id: View; readonly name: string; readonly Icon: TablerIcon }> =
  [
    { id: "inbox", name: "Inbox", Icon: IconInbox },
    { id: "day", name: "Day", Icon: IconLayoutList },
    { id: "focus", name: "Focus", Icon: IconClockPlay },
    { id: "week", name: "Week", Icon: IconCalendarWeek },
  ]

/** Vision 1: the day as a page set in the Swiss manner. */
export function Grid() {
  return (
    <Providers>
      <Page />
      <Messages className={styles.messages} toastClass={styles.message} />
    </Providers>
  )
}

function Page() {
  const tide = useTide()
  const { state, today } = tide
  const [view, setView] = useState<View>("day")
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<Editing>({ open: false })
  const scroller = useRef<HTMLDivElement>(null)
  const day = useRef<HTMLOListElement>(null)

  const placer = usePlacing({
    tide,
    rule: "snap",
    locate: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const track = day.current?.getBoundingClientRect()
      if (box === undefined || track === undefined || box.height === 0) return null
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
      return DAY_START + (y - track.top) / SCALE
    },
    scroller: () => scroller.current,
    reveal: (start) => {
      const box = scroller.current
      if (box === null) return
      const y = top(start)
      if (y < box.scrollTop + 40 || y > box.scrollTop + box.clientHeight - 120)
        box.scrollTo({ top: y - box.clientHeight / 3, behavior: "instant" })
    },
    onLift: () => setView("day"),
    onPlaced: setSelected,
  })

  const jumpToNow = (behavior: ScrollBehavior) => {
    const box = scroller.current
    box?.scrollTo({ top: top(state.now / 60) - box.clientHeight / 3, behavior })
  }
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current || view !== "day") return
    opened.current = true
    jumpToNow("instant")
  })

  const edit = (task: Task) => setEditing({ open: true, task })
  const actionsOf = (task: Task) => taskActions({ tide, placer, task, words: MOVES, onEdit: edit })
  const week = weekOf(state.tasks, today)
  const first = week[0]?.date ?? today
  const focus = subject(state, selected)

  return (
    <main className={styles.page} data-view={view}>
      <header className={styles.header}>
        {view === "week" ? (
          <h1>
            Past week
            <span>
              {first.getDate()} {first.getMonth() === today.getMonth() ? "" : month(first)} to{" "}
              {today.getDate()} {month(today)}
            </span>
          </h1>
        ) : (
          <h1>
            {weekday(today)} {today.getDate()}
            <span>
              {month(today)} {today.getFullYear()}
            </span>
          </h1>
        )}
        <div className={styles.controls}>
          <Link
            href="/"
            prefetch={false}
            className={styles.home}
            aria-label="Tide, all five visions"
          >
            Tide
          </Link>
          <ToggleGroup
            className={styles.views}
            aria-label="View"
            value={[view === "week" ? "week" : "day"]}
            onValueChange={(value: ReadonlyArray<View>) => {
              if (value[0] !== undefined) setView(value[0])
            }}
          >
            <Toggle value="day">Day</Toggle>
            <Toggle value="week">Week</Toggle>
          </ToggleGroup>
          <Toggle
            className={styles.fast}
            pressed={tide.fast}
            onPressedChange={tide.setFast}
            aria-label="60× time: one minute passes each second"
          >
            <IconPlayerTrackNext size={16} aria-hidden="true" />
            60× time
          </Toggle>
        </div>
      </header>

      {view === "week" ? (
        <WeekTable days={week} />
      ) : (
        <div className={styles.columns}>
          <Inbox
            tide={tide}
            placer={placer}
            actionsOf={actionsOf}
            onAdd={() => setEditing({ open: true })}
          />
          <section className={styles.day} aria-labelledby="day-title">
            <div className={styles.head}>
              <h2 id="day-title">Day</h2>
              <Button className={styles.quiet} onClick={() => jumpToNow(gliding())}>
                Now, {clock(state.now / 60)}
              </Button>
            </div>
            <div className={styles.scroller} ref={scroller}>
              <Timeline
                tide={tide}
                placer={placer}
                track={day}
                selected={focus?.id}
                actionsOf={actionsOf}
                onSelect={(id) => {
                  setSelected(id)
                }}
              />
            </div>
            <PlacingBar placer={placer} className={styles.placing} verb="Place here" />
          </section>
          <Focus
            tide={tide}
            task={focus}
            selected={state.tasks.find(({ id }) => id === selected)}
            actionsOf={actionsOf}
          />
        </div>
      )}

      <nav className={styles.tabs} aria-label="Views">
        {TABS.map(({ id, name, Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            onClick={() => setView(id)}
          >
            <Icon size={20} stroke={1.5} aria-hidden="true" />
            {name}
            {id === "focus" && state.activeId !== null && focus !== undefined ? (
              <span className={styles.tabTime}>{timer(reading(focus).left)}</span>
            ) : null}
          </button>
        ))}
      </nav>

      <div ref={placer.ghost} className={styles.ghost} hidden={!placer.dragging} aria-hidden="true">
        {placer.task === undefined ? null : (
          <p>
            <Square category={placer.task.category} />
            {placer.task.title}
            <span>{length(placer.task.minutes)}</span>
          </p>
        )}
      </div>
      <TaskDialog
        key={`${editing.task?.id ?? "new"}-${editing.open}`}
        editing={editing}
        onClose={() => setEditing({ ...editing, open: false })}
        tide={tide}
        classes={styles}
        mark={(category) => <Square category={category} />}
      />
      <Announcer placer={placer} timer={timerWords(state)} />
    </main>
  )
}

type ActionsOf = (task: Task) => ReturnType<typeof taskActions>

function Inbox({
  tide,
  placer,
  actionsOf,
  onAdd,
}: {
  readonly tide: Tide
  readonly placer: Placer
  readonly actionsOf: ActionsOf
  readonly onAdd: () => void
}) {
  const tasks = waiting(tide.state.tasks)
  const open = tasks.filter((task) => !task.done)
  return (
    <section className={styles.inbox} aria-labelledby="inbox-title" data-waiting="">
      <div className={styles.head}>
        <h2 id="inbox-title">Inbox</h2>
        <Button className={styles.quiet} onClick={onAdd} data-fallback="">
          <IconPlus size={16} aria-hidden="true" />
          Add task
        </Button>
      </div>
      <p className={styles.note}>
        {open.length === 0
          ? "Every task has a place. Add one when something comes up."
          : `${open.length} waiting, ${length(sum(open.map((task) => task.minutes)))}. Drag one onto the day, or press it to choose a time.`}
      </p>
      <ul className={styles.rows}>
        {tasks.map((task) => (
          <ActionContext key={task.id} actions={actionsOf(task)} classes={styles}>
            <li
              className={styles.row}
              data-done={task.done || undefined}
              data-lifted={placer.current?.id === task.id || undefined}
              onPointerDown={task.done ? undefined : placer.grab(task)}
            >
              <Square category={task.category} />
              <button
                type="button"
                data-task={task.id}
                disabled={task.done}
                onClick={() => placer.begin(task)}
              >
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
    </section>
  )
}

function Timeline({
  tide,
  placer,
  track,
  selected,
  actionsOf,
  onSelect,
}: {
  readonly tide: Tide
  readonly placer: Placer
  readonly track: React.RefObject<HTMLOListElement | null>
  readonly selected: string | undefined
  readonly actionsOf: ActionsOf
  readonly onSelect: (id: string) => void
}) {
  const { state } = tide
  const { current, task: placed } = placer
  return (
    <>
      <div
        className={styles.hours}
        aria-hidden="true"
        style={{ height: top(DAY_END) }}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          placer.moveTo(DAY_START + (event.clientY - box.top) / SCALE)
        }}
      >
        {HOURS.map((hour) => (
          <span key={hour} style={{ top: top(hour) }}>
            {clock(hour)}
          </span>
        ))}
      </div>
      <ol className={styles.track} ref={track} aria-label="Scheduled tasks">
        {scheduled(state.tasks).map((task) => (
          <ActionContext key={task.id} actions={actionsOf(task)} classes={styles}>
            <Block
              task={task}
              selected={task.id === selected}
              active={task.id === state.activeId}
              running={state.running}
              lifted={current?.id === task.id}
              onPointerDown={placer.grab(task)}
              onSelect={() => onSelect(task.id)}
            />
          </ActionContext>
        ))}
      </ol>
      {current !== null && placed !== undefined && current.start !== null ? (
        <div
          className={styles.preview}
          data-clash={current.clash ?? undefined}
          style={{
            transform: `translateY(${top(current.start)}px)`,
            height: placed.minutes * SCALE,
          }}
          aria-hidden="true"
        >
          <span>{placer.words}</span>
        </div>
      ) : null}
      <div
        className={styles.now}
        aria-hidden="true"
        style={{ transform: `translateY(${top(Math.min(state.now / 60, DAY_END))}px)` }}
      >
        <span>{clock(state.now / 60)}</span>
      </div>
    </>
  )
}

function Block({
  task,
  selected,
  active,
  running,
  lifted,
  onSelect,
  ...props
}: {
  readonly task: Scheduled
  readonly selected: boolean
  readonly active: boolean
  readonly running: boolean
  readonly lifted: boolean
  readonly onSelect: () => void
} & React.ComponentProps<"li">) {
  return (
    <li
      {...props}
      className={styles.block}
      style={{ top: top(task.start), height: task.minutes * SCALE }}
      data-size={task.minutes < 30 ? "s" : task.minutes < 45 ? "m" : "l"}
      data-done={task.done || undefined}
      data-active={active || undefined}
      data-lifted={lifted || undefined}
    >
      <span className={styles.band} aria-hidden="true">
        <i style={{ transform: `scaleY(${share(task)})` }} />
      </span>
      <button type="button" data-task={task.id} aria-pressed={selected} onClick={onSelect}>
        <Square category={task.category} />
        <strong>{task.title}</strong>
        <small>
          <span>{categoryName(task.category)}</span>
          {task.done ? <span>, done</span> : null}
          {active ? <span>{running ? ", in focus" : ", paused"}</span> : null}
        </small>
        <time>
          <span className="sr-only">, </span>
          {clock(task.start)}
          <span className={styles.until}> to {clock(task.start + task.minutes)}</span>
        </time>
      </button>
    </li>
  )
}

function Focus({
  tide,
  task,
  selected,
  actionsOf,
}: {
  readonly tide: Tide
  readonly task: Task | undefined
  readonly selected: Task | undefined
  readonly actionsOf: ActionsOf
}) {
  const { state } = tide
  const totals = todayTotals(state.tasks)
  const active = task !== undefined && task.id === state.activeId
  const other = active && selected !== undefined && selected.id !== task.id ? selected : undefined
  const next = scheduled(state.tasks).find(
    ({ id, start, done }) => !done && id !== task?.id && start > state.now / 60,
  )
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <div className={styles.head}>
        <h2 id="focus-title">Focus</h2>
        <p>{active ? (state.running ? "Running" : "Paused") : "Ready"}</p>
      </div>
      {task === undefined ? (
        <p className={styles.note}>Nothing is left to focus on. Add a task or place one.</p>
      ) : (
        <>
          <h3 className={styles.subject}>{task.title}</h3>
          <p className={styles.meta}>
            <Square category={task.category} />
            {categoryName(task.category)}
            <span>{task.start === null ? "In the inbox" : span(task.start, task.minutes)}</span>
          </p>
          <Numerals task={task} />
          <Progress.Root value={Math.round(share(task) * 100)} aria-label="Focus on this task">
            <Progress.Track className={styles.progress} data-active={active || undefined}>
              <i style={{ transform: `scaleX(${share(task)})` }} />
            </Progress.Track>
          </Progress.Root>
          <p className={styles.spread}>
            <span>{length(Math.floor(task.focused / 60))} focused</span>
            <span>{length(task.minutes)} planned</span>
          </p>
          <div className={styles.run}>
            {active && state.running ? (
              <Button
                className={styles.primary}
                data-run=""
                onClick={() => {
                  tide.pause()
                  keepFocus("[data-run]")
                }}
              >
                <IconPlayerPauseFilled size={18} aria-hidden="true" />
                Pause
              </Button>
            ) : (
              <Button
                className={styles.primary}
                data-run=""
                onClick={() => {
                  tide.start(task.id)
                  keepFocus("[data-run]")
                }}
              >
                <IconPlayerPlayFilled size={18} aria-hidden="true" />
                {active ? "Resume" : "Start focus"}
              </Button>
            )}
            <Button
              className={styles.secondary}
              disabled={!active}
              focusableWhenDisabled
              onClick={() => {
                tide.stop()
                keepFocus("[data-run]")
              }}
            >
              <IconPlayerStopFilled size={18} aria-hidden="true" />
              Stop
            </Button>
          </div>
          <Actions actions={actionsOf(task)} label={`Actions for ${task.title}`} />
          {other === undefined ? null : (
            <>
              <h3 className={styles.small}>Selected: {other.title}</h3>
              <Actions actions={actionsOf(other)} label={`Actions for ${other.title}`} withFocus />
            </>
          )}
        </>
      )}
      <dl className={styles.figures}>
        <div>
          <dt>Focused today</dt>
          <dd>{length(totals.focused)}</dd>
        </div>
        <div>
          <dt>Planned today</dt>
          <dd>{length(totals.planned)}</dd>
        </div>
        <div>
          <dt>Tasks done</dt>
          <dd>
            {totals.done} of {totals.count}
          </dd>
        </div>
        <div>
          <dt>Next</dt>
          <dd>
            {next === undefined ? "Nothing more today" : `${clock(next.start)}, ${next.title}`}
          </dd>
        </div>
      </dl>
    </section>
  )
}

function Numerals({ task }: { readonly task: Task }) {
  const { left, over } = reading(task)
  return (
    <p className={styles.numerals} data-long={Math.abs(left) >= 3600 || undefined}>
      <span>{timer(left)}</span>
      <small>{over ? "past the plan" : "left"}</small>
    </p>
  )
}

/** The steps for a task under the timer. The timer's own button already starts and pauses it. */
function Actions({
  actions,
  label,
  withFocus = false,
}: {
  readonly actions: ReturnType<typeof taskActions>
  readonly label: string
  readonly withFocus?: boolean
}) {
  return (
    <ul className={styles.actions} aria-label={label}>
      {actions
        .filter(({ id }) => withFocus || id !== "focus")
        .map(({ id, label: name, Icon, run }) => (
          <li key={id}>
            <Button onClick={run}>
              <Icon size={18} stroke={1.5} aria-hidden="true" />
              {name}
            </Button>
          </li>
        ))}
    </ul>
  )
}
