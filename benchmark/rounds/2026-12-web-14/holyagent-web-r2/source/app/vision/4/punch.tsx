"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { Button } from "@base-ui/react/button"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCornerDownLeft,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlayerTrackNextFilled,
  IconPlus,
} from "@tabler/icons-react"
import Link from "next/link"
import { useRef, useState } from "react"

import { ActionContext, ActionMenu, type TaskAction, taskActions } from "../../tide/actions"
import { categoryName, STEP, type Task } from "../../tide/data"
import { Announcer, Messages, PlacingBar, Providers } from "../../tide/parts"
import { reading, subject, timerWords, todayTotals, waiting, weekOf } from "../../tide/state"
import { type Editing, TaskDialog } from "../../tide/task-dialog"
import { clock, hours, length, monthShort, span, timer, weekdayShort } from "../../tide/time"
import { type Placer, usePlacing } from "../../tide/use-placing"
import { focusOn, keepFocus, type Tide, useTide } from "../../tide/use-tide"
import { Card, minuteOnCard } from "./card"
import { COMMANDS, parse, suggest } from "./command"
import { Shape } from "./shape"
import { WeekPile } from "./week-pile"

import styles from "./punch.module.css"

const MOVES = { place: "Punch in", move: "Move", back: "To queue" }

type View = "day" | "week"

/** Vision 4: the day as a punch card. */
export function Punch({ fonts }: { readonly fonts: string }) {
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
  const [view, setView] = useState<View>("day")
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<Editing>({ open: false })
  const [line, setLine] = useState("")
  const cells = useRef<HTMLOListElement>(null)

  const placer = usePlacing({
    tide,
    rule: "refuse",
    locate: (x, y) => {
      const box = cells.current?.getBoundingClientRect()
      return box === undefined ? null : minuteOnCard(box, x, y)
    },
    reveal: () =>
      document
        .querySelector("[data-card-preview] span")
        ?.scrollIntoView({ block: "nearest", behavior: "instant" }),
    onLift: () => setView("day"),
    onPlaced: setSelected,
  })

  const actionsOf = (task: Task) =>
    taskActions({
      tide,
      placer,
      task,
      words: MOVES,
      onEdit: (edited) => setEditing({ open: true, task: edited }),
    })
  const totals = todayTotals(state.tasks)
  const focus = subject(state, selected)
  const chosen = state.tasks.find(({ id }) => id === selected) ?? focus

  const fill = (text: string) => {
    setLine(text)
    focusOn("[data-line]")
  }

  return (
    <main className={`${fonts} ${styles.page}`} data-view={view}>
      <div className={styles.top}>
        <Link href="/" prefetch={false} className={styles.home} aria-label="Tide, all five visions">
          Tide
        </Link>
        <CommandLine
          tide={tide}
          line={line}
          onLine={setLine}
          onSelect={setSelected}
          onView={setView}
        />
        <ToggleGroup
          className={styles.views}
          aria-label="View"
          value={[view]}
          onValueChange={([next]: ReadonlyArray<View>) => {
            if (next !== undefined) setView(next)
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
          <IconPlayerTrackNextFilled size={16} aria-hidden="true" />
          60× time
        </Toggle>
      </div>

      <header className={styles.masthead}>
        <h1>
          {weekdayShort(today)} {today.getDate()} {monthShort(today)}
        </h1>
        <dl>
          <div>
            <dt>Planned</dt>
            <dd>{hours(totals.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{hours(totals.focused)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {totals.done}/{totals.count}
            </dd>
          </div>
        </dl>
      </header>

      {view === "week" ? (
        <WeekPile days={weekOf(state.tasks, today)} />
      ) : (
        <>
          <div className={styles.left}>
            <Queue
              tasks={waiting(state.tasks)}
              placer={placer}
              actionsOf={actionsOf}
              onAdd={() => setEditing({ open: true })}
            />
            <section className={styles.commands} aria-labelledby="commands-title">
              <h2 id="commands-title" className={styles.bar}>
                Commands
              </h2>
              <ul>
                {COMMANDS.map(({ example, does }) => (
                  <li key={example}>
                    <button type="button" onClick={() => fill(example)}>
                      <code>{example}</code>
                      <span>
                        <span className="sr-only">, </span>
                        {does}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
          <section className={styles.middle} aria-label="The day's card">
            <Card
              state={state}
              placer={placer}
              cells={cells}
              selected={chosen?.id}
              actionsOf={actionsOf}
              onSelect={setSelected}
            />
          </section>
          <TimerPanel
            tide={tide}
            placer={placer}
            task={focus}
            chosen={chosen}
            picked={selected !== null}
            actionsOf={actionsOf}
          />
        </>
      )}

      <div ref={placer.ghost} className={styles.ghost} hidden={!placer.dragging} aria-hidden="true">
        {placer.task === undefined ? null : (
          <p data-clash={placer.current?.clash ?? undefined}>
            <strong>{placer.task.title}</strong>
            <span>
              {placer.current?.start === null || placer.current === null
                ? length(placer.task.minutes)
                : placer.words}
            </span>
          </p>
        )}
      </div>
      <TaskDialog
        key={`${editing.task?.id ?? "new"}-${editing.open}`}
        editing={editing}
        onClose={() => setEditing({ ...editing, open: false })}
        tide={tide}
        classes={styles}
        mark={(category) => <Shape category={category} />}
      />
      <Announcer placer={placer} timer={timerWords(state)} />
    </main>
  )
}

/** The line the whole day can be driven from, with its answer under it. */
function CommandLine({
  tide,
  line,
  onLine,
  onSelect,
  onView,
}: {
  readonly tide: Tide
  readonly line: string
  readonly onLine: (line: string) => void
  readonly onSelect: (id: string) => void
  readonly onView: (view: View) => void
}) {
  const { state } = tide
  const [answer, setAnswer] = useState<{ text: string; wrong: boolean } | null>(null)
  const phrases = suggest(line, state.tasks)

  const run = () => {
    if (line.trim() === "") return
    const command = parse(line, state.tasks)
    if (command.kind === "wrong") {
      setAnswer({ text: command.why, wrong: true })
      return
    }
    const reply = (text: string) => {
      setAnswer({ text, wrong: false })
      onLine("")
    }
    switch (command.kind) {
      case "add": {
        onSelect(tide.add(command.draft))
        onView("day")
        return reply(`Added ${command.draft.title}`)
      }
      case "start":
        tide.start(command.task.id)
        onSelect(command.task.id)
        return reply(`Running ${command.task.title}`)
      case "done":
        tide.setDone(command.task, true)
        return reply(`Done ${command.task.title}`)
      case "move":
        tide.place(command.task, command.start)
        onSelect(command.task.id)
        onView("day")
        return reply(`${command.task.title} at ${clock(command.start)}`)
      case "back":
        if (command.task.start !== null) tide.unplace(command.task)
        return reply(`${command.task.title} is in the queue`)
      case "remove":
        tide.remove(command.task)
        return reply(`Removed ${command.task.title}`)
      case "pause":
        tide.pause()
        return reply(state.activeId === null ? "No timer is running" : "Paused")
      case "stop":
        tide.stop()
        return reply(state.activeId === null ? "No timer is running" : "Stopped")
      case "view":
        onView(command.view)
        return reply(`Showing the ${command.view}`)
    }
  }

  return (
    <form
      className={styles.command}
      onSubmit={(event) => {
        event.preventDefault()
        run()
      }}
    >
      <Autocomplete.Root
        items={phrases}
        mode="none"
        value={line}
        onValueChange={(value) => {
          onLine(value)
          setAnswer(null)
        }}
      >
        <label htmlFor="command-line">
          <span aria-hidden="true">&gt;</span>
          <span className="sr-only">Command</span>
          <Autocomplete.Input
            id="command-line"
            data-line=""
            placeholder="Type a command: start 3"
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <Autocomplete.Portal>
          <Autocomplete.Positioner sideOffset={0} align="start" style={{ zIndex: 50 }}>
            <Autocomplete.Popup
              className={styles.phrases}
              data-empty={phrases.length === 0 || undefined}
            >
              <Autocomplete.List>
                {(phrase: string) => (
                  <Autocomplete.Item key={phrase} value={phrase} className={styles.phrase}>
                    {phrase}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      <output data-wrong={answer?.wrong || undefined}>
        {answer?.text ?? `${clock(state.now / 60)}`}
      </output>
      <Button type="submit" aria-label="Run the command">
        <IconCornerDownLeft size={20} aria-hidden="true" />
      </Button>
    </form>
  )
}

function Queue({
  tasks,
  placer,
  actionsOf,
  onAdd,
}: {
  readonly tasks: ReadonlyArray<Task>
  readonly placer: Placer
  readonly actionsOf: (task: Task) => ReadonlyArray<TaskAction>
  readonly onAdd: () => void
}) {
  return (
    <section
      className={styles.queue}
      aria-labelledby="queue-title"
      data-waiting=""
      data-back={placer.current?.back || undefined}
    >
      <div className={styles.bar}>
        <h2 id="queue-title">Queue</h2>
        <Button onClick={onAdd} data-fallback="">
          <IconPlus size={16} stroke={3} aria-hidden="true" />
          Add
          <span className="sr-only"> a task</span>
        </Button>
      </div>
      {tasks.length === 0 ? (
        <p>Empty. Add a task, or drag one off the card.</p>
      ) : (
        <ul>
          {tasks.map((task) => (
            <ActionContext key={task.id} actions={actionsOf(task)} classes={styles}>
              <li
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
                  <code>{task.number}</code>
                  <strong>
                    <Shape category={task.category} size={11} />
                    <span className="sr-only">{categoryName(task.category)}: </span>
                    {task.title}
                  </strong>
                  <span>
                    {task.minutes}
                    <span className="sr-only"> minutes{task.done ? ", done" : ""}</span>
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

function TimerPanel({
  tide,
  placer,
  task,
  chosen,
  picked,
  actionsOf,
}: {
  readonly tide: Tide
  readonly placer: Placer
  readonly task: Task | undefined
  readonly chosen: Task | undefined
  /** Whether the person chose the task; a small screen only then gives its actions room. */
  readonly picked: boolean
  readonly actionsOf: (task: Task) => ReadonlyArray<TaskAction>
}) {
  const { state } = tide
  const active = task !== undefined && task.id === state.activeId
  const running = active && state.running
  return (
    <div className={styles.right} data-picked={picked || placer.byKeys || undefined}>
      <section className={styles.timer} aria-labelledby="timer-title">
        <h2 id="timer-title" className={styles.bar}>
          Timer
          <span>{running ? "running" : active ? "paused" : "ready"}</span>
        </h2>
        {task === undefined ? (
          <p>Every task is done.</p>
        ) : (
          <>
            <p
              className={styles.time}
              data-long={Math.abs(reading(task).left) >= 3600 || undefined}
            >
              {timer(reading(task).left)}
              <span className="sr-only">{reading(task).over ? " past the plan" : " left"}</span>
            </p>
            <p className={styles.on}>
              <strong>{task.title}</strong>
            </p>
            <div className={styles.tally}>
              <p>
                {reading(task).over
                  ? "All slots punched, time runs over"
                  : `${Math.floor(task.focused / 60 / STEP)} of ${task.minutes / STEP} slots punched`}
              </p>
              <span aria-hidden="true">
                {Array.from({ length: task.minutes / STEP }, (_, slot) => (
                  <i key={slot} data-full={task.focused / 60 >= (slot + 1) * STEP || undefined} />
                ))}
              </span>
            </div>
            <div className={styles.start}>
              <Button
                className={styles.primary}
                data-run=""
                onClick={() => (running ? tide.pause() : tide.start(task.id))}
              >
                {running ? (
                  <IconPlayerPauseFilled size={20} aria-hidden="true" />
                ) : (
                  <IconPlayerPlayFilled size={20} aria-hidden="true" />
                )}
                {running ? "Pause" : active ? "Resume" : "Start"}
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
            </div>
          </>
        )}
      </section>
      <section className={styles.selected} aria-label="Selected task">
        {placer.byKeys ? (
          <PlacingBar placer={placer} className={styles.placing} verb="Punch here" />
        ) : chosen === undefined ? null : (
          <>
            <h2 className={styles.bar}>
              Task {chosen.number}
              <span>
                {chosen.start === null ? "in the queue" : span(chosen.start, chosen.minutes)}
              </span>
            </h2>
            <p className={styles.name}>{chosen.title}</p>
            <p className={styles.kind}>
              <Shape category={chosen.category} /> {categoryName(chosen.category)},{" "}
              {length(chosen.minutes)}
              {chosen.done ? ", done" : ""}
            </p>
            <ul aria-label={`Actions for ${chosen.title}`}>
              {actionsOf(chosen)
                .filter(({ id }) => id !== "focus" || chosen.id !== task?.id)
                .map(({ id, label, Icon, run }) => (
                  <li key={id}>
                    <Button onClick={run}>
                      <Icon size={18} stroke={2.25} aria-hidden="true" />
                      {label}
                    </Button>
                  </li>
                ))}
            </ul>
          </>
        )}
      </section>
    </div>
  )
}
