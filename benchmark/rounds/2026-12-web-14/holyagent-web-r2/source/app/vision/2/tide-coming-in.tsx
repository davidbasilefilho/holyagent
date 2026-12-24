"use client"

import { Button } from "@base-ui/react/button"
import { Progress } from "@base-ui/react/progress"
import { Toggle } from "@base-ui/react/toggle"
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlayerTrackNext,
  IconPlus,
  IconRipple,
  IconX,
} from "@tabler/icons-react"
import Link from "next/link"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { ActionContext, ActionMenu, type TaskAction, taskActions } from "../../tide/actions"
import { CategoryIcon } from "../../tide/category-icon"
import { CATEGORIES, categoryName, DAY_END, DAY_START, type Task } from "../../tide/data"
import { Announcer, IconButton, Messages, PlacingBar, Providers } from "../../tide/parts"
import {
  reading,
  type Scheduled,
  scheduled,
  share,
  subject,
  timerWords,
  todayTotals,
  waiting,
  weekOf,
} from "../../tide/state"
import { type Editing, TaskDialog } from "../../tide/task-dialog"
import { clock, length, month, span, timer, weekday } from "../../tide/time"
import { type Placer, usePlacing } from "../../tide/use-placing"
import { gliding, focusOn, keepFocus, type Tide, useTide } from "../../tide/use-tide"
import { WeekSheet } from "./week-sheet"

import styles from "./tide.module.css"

const LENGTH = DAY_END - DAY_START
const HOURS = Array.from({ length: LENGTH / 60 + 1 }, (_, index) => DAY_START + index * 60)

/** Where a minute lies along the river, as a share of its length. */
const along = (minute: number) => `${((minute - DAY_START) / LENGTH) * 100}%`

const MOVES = { place: "Set afloat", move: "Move", back: "To the shelf" }

type ActionsOf = (task: Task) => ReadonlyArray<TaskAction>

/** Vision 2: the day as a river, with the tide coming in. */
export function TideComingIn({ fonts }: { readonly fonts: string }) {
  return (
    <Providers fonts={fonts}>
      <Page fonts={fonts} />
      <Messages className={styles.messages} toastClass={styles.message} />
    </Providers>
  )
}

function Page({ fonts }: { readonly fonts: string }) {
  const tide = useTide()
  const { state, today } = tide
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<Editing>({ open: false })
  const [weekOpen, setWeekOpen] = useState(false)
  const river = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLOListElement>(null)

  /** Pixels from the start of the river to a minute. */
  const offset = (minute: number) =>
    ((track.current?.offsetWidth ?? 0) * (minute - DAY_START)) / LENGTH

  const placer = usePlacing({
    tide,
    rule: "snap",
    axis: "x",
    locate: (x, y) => {
      const box = river.current?.getBoundingClientRect()
      const line = track.current?.getBoundingClientRect()
      if (box === undefined || line === undefined) return null
      if (x < box.left || x > box.right || y < box.top - 16 || y > box.bottom + 16) return null
      return DAY_START + ((x - line.left) / line.width) * LENGTH
    },
    scroller: () => river.current,
    reveal: (start) => {
      const box = river.current
      if (box === null) return
      const x = offset(start)
      if (x < box.scrollLeft + 24 || x > box.scrollLeft + box.clientWidth - 220)
        box.scrollTo({ left: x - box.clientWidth / 3, behavior: gliding() })
    },
    onPlaced: setSelected,
  })

  const showNow = (behavior: ScrollBehavior) => {
    const box = river.current
    box?.scrollTo({ left: offset(state.now / 60) - box.clientWidth * 0.36, behavior })
  }
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    showNow("instant")
  })
  const drift = (direction: 1 | -1) =>
    river.current?.scrollBy({
      left: direction * river.current.clientWidth * 0.6,
      behavior: gliding(),
    })

  const chosen = state.tasks.find(({ id, start }) => id === selected && start !== null)
  const focus = subject(state, selected)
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
    <main className={`${fonts} ${styles.page}`}>
      <header className={styles.header}>
        <h1>
          {weekday(today)}, {today.getDate()} {month(today)}
        </h1>
        <div className={styles.controls}>
          <Link
            href="/"
            prefetch={false}
            className={styles.home}
            aria-label="Tide, all five visions"
          >
            Tide
          </Link>
          <Toggle
            className={styles.soft}
            pressed={tide.fast}
            onPressedChange={tide.setFast}
            aria-label="60× time: one minute passes each second"
          >
            <IconPlayerTrackNext size={18} aria-hidden="true" />
            60× time
          </Toggle>
          <Button className={styles.soft} onClick={() => setWeekOpen(true)}>
            <IconRipple size={18} aria-hidden="true" />
            Past week
          </Button>
        </div>
        <Progress.Root
          className={styles.plan}
          value={Math.round((totals.focused / Math.max(totals.planned, 1)) * 100)}
          aria-label="The day's plan, focused so far"
        >
          <Progress.Track className={styles.line}>
            <i
              style={{
                transform: `scaleX(${Math.min(1, totals.focused / Math.max(totals.planned, 1))})`,
              }}
            />
          </Progress.Track>
          <p>
            {length(Math.floor(totals.focused))} focused of {length(totals.planned)} planned,{" "}
            {totals.done} of {totals.count} tasks done
          </p>
        </Progress.Root>
      </header>

      <section className={styles.band} aria-label="The day as a river">
        <div className={styles.water}>
          <div className={styles.deep} aria-hidden="true" />
          <div className={styles.river} ref={river}>
            <River
              tide={tide}
              placer={placer}
              track={track}
              selected={selected}
              actionsOf={actionsOf}
              onSelect={(id) => setSelected((current) => (current === id ? null : id))}
            />
          </div>
          <div className={styles.surface} aria-hidden="true" />
        </div>
        <div className={styles.strip}>
          {placer.byKeys ? (
            <PlacingBar placer={placer} className={styles.placing} verb="Set down" />
          ) : chosen === undefined ? (
            <ul className={styles.legend} aria-label="Kinds of task">
              {CATEGORIES.map(({ id, name }) => (
                <li key={id} data-category={id}>
                  <CategoryIcon category={id} />
                  {name}
                </li>
              ))}
            </ul>
          ) : (
            <div className={styles.chosen} key={chosen.id}>
              <p>
                <strong>{chosen.title}</strong> {span(chosen.start ?? 0, chosen.minutes)}
              </p>
              <ul aria-label={`Actions for ${chosen.title}`}>
                {actionsOf(chosen).map(({ id, label, Icon, run }) => (
                  <li key={id}>
                    <Button onClick={run}>
                      <Icon size={18} aria-hidden="true" />
                      {label}
                    </Button>
                  </li>
                ))}
              </ul>
              <IconButton
                label="Close the actions"
                tip="Close"
                tipClass={styles.tip}
                className={styles.round}
                onClick={() => {
                  setSelected(null)
                  focusOn(`[data-task="${chosen.id}"]`)
                }}
              >
                <IconX size={18} aria-hidden="true" />
              </IconButton>
            </div>
          )}
          <div className={styles.drift}>
            <IconButton
              label="Earlier hours"
              tipClass={styles.tip}
              className={styles.round}
              onClick={() => drift(-1)}
            >
              <IconChevronLeft size={20} aria-hidden="true" />
            </IconButton>
            <Button className={styles.soft} onClick={() => showNow(gliding())}>
              Now
            </Button>
            <IconButton
              label="Later hours"
              tipClass={styles.tip}
              className={styles.round}
              onClick={() => drift(1)}
            >
              <IconChevronRight size={20} aria-hidden="true" />
            </IconButton>
          </div>
        </div>
      </section>

      <div className={styles.bank}>
        <Shelf
          tide={tide}
          placer={placer}
          actionsOf={actionsOf}
          onAdd={() => setEditing({ open: true })}
        />
        <Focus tide={tide} task={focus} />
      </div>

      <div ref={placer.ghost} className={styles.ghost} hidden={!placer.dragging} aria-hidden="true">
        {placer.task === undefined ? null : (
          <p data-category={placer.task.category}>
            <CategoryIcon category={placer.task.category} />
            {placer.task.title}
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
      <WeekSheet
        open={weekOpen}
        onClose={() => setWeekOpen(false)}
        days={weekOf(state.tasks, today)}
      />
      <Announcer placer={placer} timer={timerWords(state)} />
    </main>
  )
}

function River({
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
  readonly selected: string | null
  readonly actionsOf: ActionsOf
  readonly onSelect: (id: string) => void
}) {
  const { state } = tide
  const tasks = scheduled(state.tasks)
  const { current, task: placed } = placer
  return (
    <div className={styles.stream}>
      <div className={styles.hours} aria-hidden="true">
        {HOURS.map((hour) => (
          <span key={hour} style={{ left: along(hour) }}>
            {clock(hour)}
          </span>
        ))}
      </div>
      <div className={styles.depths} aria-hidden="true">
        {tasks.map((task) => (
          <i
            key={task.id}
            style={{
              left: along(task.start),
              width: `${(task.minutes / LENGTH) * 100}%`,
              transform: `scaleX(${share(task)})`,
            }}
          />
        ))}
      </div>
      <div
        className={styles.now}
        style={{ left: along(Math.min(state.now / 60, DAY_END)) }}
        aria-hidden="true"
      >
        <span>Now, {clock(state.now / 60)}</span>
      </div>
      <ol className={styles.track} ref={track} aria-label="Scheduled tasks">
        {tasks.map((task) => (
          <ActionContext key={task.id} actions={actionsOf(task)} classes={styles}>
            <Block
              task={task}
              selected={task.id === selected}
              state={
                task.id === state.activeId ? (state.running ? "in focus" : "paused") : undefined
              }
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
          style={{ left: along(current.start), width: `${(placed.minutes / LENGTH) * 100}%` }}
          aria-hidden="true"
        >
          <span>{current.clash === null ? clock(current.start) : "Taken"}</span>
        </div>
      ) : null}
    </div>
  )
}

function Block({
  task,
  selected,
  state,
  lifted,
  onSelect,
  ...props
}: {
  readonly task: Scheduled
  readonly selected: boolean
  readonly state: string | undefined
  readonly lifted: boolean
  readonly onSelect: () => void
} & React.ComponentProps<"li">) {
  const { title, category, minutes, start, done } = task
  return (
    <li
      {...props}
      className={styles.block}
      style={{ left: along(start), width: `${(minutes / LENGTH) * 100}%` }}
      data-category={category}
      data-size={minutes < 30 ? "s" : minutes < 45 ? "m" : "l"}
      data-done={done || undefined}
      data-active={state === undefined ? undefined : ""}
      data-lifted={lifted || undefined}
    >
      <button
        key={start}
        type="button"
        data-task={task.id}
        aria-pressed={selected}
        onClick={onSelect}
      >
        <span className="sr-only">
          {categoryName(category)}: {title}, {span(start, minutes)}
          {done ? ", done" : ""}
          {state === undefined ? "" : `, ${state}`}
        </span>
        <span className={styles.words} aria-hidden="true">
          <span className={styles.kind}>
            {done ? (
              <IconCheck size={18} aria-hidden="true" />
            ) : (
              <CategoryIcon category={category} />
            )}
            <small>{clock(start)}</small>
          </span>
          <strong>{title}</strong>
        </span>
      </button>
    </li>
  )
}

function Shelf({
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
  return (
    <section
      className={styles.shelf}
      aria-labelledby="shelf-title"
      data-waiting=""
      data-back={placer.current?.back || undefined}
    >
      <div className={styles.shelfHead}>
        <h2 id="shelf-title">On the bank</h2>
        <Button className={styles.soft} onClick={onAdd} data-fallback="">
          <IconPlus size={18} aria-hidden="true" />
          Add a task
        </Button>
      </div>
      {tasks.length === 0 ? (
        <p>Everything is afloat. Add a task, or bring one back from the river.</p>
      ) : (
        <ul>
          {tasks.map((task) => (
            <ActionContext key={task.id} actions={actionsOf(task)} classes={styles}>
              <li
                className={styles.chip}
                data-category={task.category}
                data-done={task.done || undefined}
                data-lifted={placer.current?.id === task.id || undefined}
                onPointerDown={task.done ? undefined : placer.grab(task)}
              >
                <button
                  type="button"
                  data-task={task.id}
                  disabled={task.done}
                  onClick={() => placer.begin(task)}
                >
                  <i>
                    {task.done ? (
                      <IconCheck size={18} aria-hidden="true" />
                    ) : (
                      <CategoryIcon category={task.category} />
                    )}
                  </i>
                  <span className="sr-only">{categoryName(task.category)}: </span>
                  <strong>{task.title}</strong>
                  <span>
                    {length(task.minutes)}
                    {task.done ? ", done" : ""}
                  </span>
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

/** Whether an element is on the screen; it counts as on it until the browser says otherwise. */
const useInView = (target: React.RefObject<HTMLElement | null>) => {
  const [inView, setInView] = useState(true)
  useEffect(() => {
    if (target.current === null) return
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry?.isIntersecting ?? true),
      { threshold: 0.4 },
    )
    observer.observe(target.current)
    return () => observer.disconnect()
  }, [target])
  return inView
}

function Focus({ tide, task }: { readonly tide: Tide; readonly task: Task | undefined }) {
  const { state } = tide
  const card = useRef<HTMLElement>(null)
  const inView = useInView(card)
  if (task === undefined)
    return (
      <section className={styles.focus} aria-labelledby="focus-title" ref={card}>
        <h2 id="focus-title">All quiet</h2>
        <p className={styles.when}>Every task is done. Add another when you are ready.</p>
      </section>
    )
  const active = task.id === state.activeId
  const running = active && state.running
  const { left, over } = reading(task)
  return (
    <section className={styles.focus} aria-labelledby="focus-title" ref={card}>
      {active && !inView ? (
        <div className={styles.mini}>
          <p>
            <strong>{timer(left)}</strong> {task.title}
          </p>
          <IconButton
            label={running ? "Pause the timer" : "Resume the timer"}
            tipClass={styles.tip}
            className={styles.round}
            onClick={() => (running ? tide.pause() : tide.start(task.id))}
          >
            {running ? (
              <IconPlayerPauseFilled size={20} aria-hidden="true" />
            ) : (
              <IconPlayerPlayFilled size={20} aria-hidden="true" />
            )}
          </IconButton>
        </div>
      ) : null}
      <div className={styles.about}>
        <h2 id="focus-title">{task.title}</h2>
        <p className={styles.when}>
          {task.start === null ? "On the shelf" : span(task.start, task.minutes)}
          {running && !over ? `, ends about ${clock(state.now / 60 + left / 60)}` : ""}
        </p>
      </div>
      <p className={styles.timer} data-long={Math.abs(left) >= 3600 || undefined}>
        <span>{timer(left)}</span>
        <small>{over ? "past the plan" : "left"}</small>
      </p>
      <Progress.Root
        className={styles.fill}
        value={Math.round(share(task) * 100)}
        aria-label="Focus on this task"
      >
        <Progress.Track className={styles.basin}>
          <div style={{ "--share": share(task) } as CSSProperties}>
            <i />
          </div>
        </Progress.Track>
        <p>
          <span>{length(Math.floor(task.focused / 60))} focused</span>
          <span>{length(task.minutes)} planned</span>
        </p>
      </Progress.Root>
      <div className={styles.run}>
        <Button
          className={styles.primary}
          data-run=""
          onClick={() => {
            if (running) tide.pause()
            else tide.start(task.id)
          }}
        >
          {running ? (
            <IconPlayerPauseFilled size={20} aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled size={20} aria-hidden="true" />
          )}
          {running ? "Pause" : active ? "Resume" : "Start focus"}
        </Button>
        <Button
          className={styles.secondary}
          disabled={!active}
          focusableWhenDisabled
          onClick={() => {
            tide.stop()
            keepFocus("[data-run]")
          }}
        >
          <IconPlayerStopFilled size={20} aria-hidden="true" />
          Stop
        </Button>
        <Button
          className={styles.secondary}
          onClick={() => {
            tide.setDone(task, true)
            focusOn("[data-run]", "[data-fallback]")
          }}
        >
          <IconCheck size={20} aria-hidden="true" />
          Done
        </Button>
      </div>
    </section>
  )
}
