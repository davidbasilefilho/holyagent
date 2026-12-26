"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { type CSSProperties, type KeyboardEvent, useRef, useState } from "react"

import { categoryName, DAY_START, STEP, TODAY } from "../../tide/data"
import {
  type EditorState,
  LandingControls,
  TaskDialog,
  TaskMenu,
  useEditor,
} from "../../tide/parts"
import { focusTask, glideFrom, leaveTask, type Placement, usePlacement } from "../../tide/placement"
import { extend, type Tide, useTide } from "../../tide/store"
import { clock, compact, countdown, length, percent, span } from "../../tide/time"
import { Card } from "./card"
import { EXAMPLES, run } from "./commands"
import { c, mark, punchedOf, slotsOf } from "./look"
import { Week } from "./week"

const SHELF = "the queue"

type View = "day" | "week"

interface PanelProps {
  readonly tide: Tide
  readonly placement: Placement
  readonly editor: EditorState
}

/** The command line, with the last answer under it. */
function Console({
  tide,
  phrase,
  setPhrase,
  setView,
  inputRef,
}: {
  readonly tide: Tide
  readonly phrase: string
  readonly setPhrase: (phrase: string) => void
  readonly setView: (view: View) => void
  readonly inputRef: React.RefObject<HTMLInputElement | null>
}) {
  const [past, setPast] = useState<ReadonlyArray<string>>([])
  const [back, setBack] = useState(0)

  const recall = (event: KeyboardEvent<HTMLInputElement>) => {
    const way = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0
    if (way === 0) return
    event.preventDefault()
    const next = Math.min(past.length, Math.max(0, back + way))
    setBack(next)
    setPhrase(next === 0 ? "" : (past.at(-next) ?? ""))
  }

  return (
    <div className={c["console"]}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (phrase.trim() === "") return
          run(phrase, tide, { setView })
          setPast((before) => [...before, phrase])
          setBack(0)
          setPhrase("")
        }}
      >
        <label htmlFor="command">
          <span className={c["hidden"]}>Command</span>
          <span aria-hidden="true">&gt;</span>
        </label>
        <input
          ref={inputRef}
          id="command"
          value={phrase}
          onChange={(event) => setPhrase(event.target.value)}
          onKeyDown={recall}
          placeholder="add swim 45m at 17:00"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="go"
        />
        <button type="submit">Run</button>
      </form>
      <div className={c["answer"]}>
        <output>{tide.notice?.text ?? "Type a command, or punch the card by hand."}</output>
        {tide.notice?.undo == null ? null : (
          <button type="button" onClick={tide.undo}>
            Undo
          </button>
        )}
      </div>
    </div>
  )
}

function Queue({
  tide,
  placement,
  editor,
  boxRef,
}: PanelProps & { readonly boxRef: React.RefObject<HTMLElement | null> }) {
  const chosen = tide.selected ?? tide.focus
  return (
    <section
      ref={boxRef}
      className={c["queue"]}
      data-over={placement.placing?.overShelf ? "" : undefined}
      aria-labelledby="queue-title"
    >
      <h2 id="queue-title">Queue</h2>
      {tide.waiting.length === 0 ? (
        <p className={c["empty"]}>The queue is empty. Every task has its slots.</p>
      ) : (
        <ul>
          {tide.waiting.map((task) => (
            <li
              key={task.id}
              data-drag=""
              data-block={task.id}
              data-done={task.done ? "" : undefined}
              data-selected={chosen?.id === task.id ? "" : undefined}
              data-held={placement.placing?.id === task.id ? "" : undefined}
              onPointerDown={placement.lift(task.id)}
            >
              <button
                type="button"
                data-focus={task.id}
                aria-pressed={chosen?.id === task.id}
                onClick={() => tide.select(task.id)}
              >
                {mark(task.category)}
                <span className={c["taskName"]}>{task.title}</span>
                <span className={c["hidden"]}>
                  , {categoryName(task.category)}
                  {task.done ? ", done" : ""},{" "}
                </span>
                <span className={c["typed"]}>{task.minutes}m</span>
              </button>
              <TaskMenu
                tide={tide}
                task={task}
                placement={placement}
                editor={editor}
                c={c}
                shelf={SHELF}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Timer({ tide }: { readonly tide: Tide }) {
  const task = tide.focus
  if (task === undefined)
    return (
      <section className={c["timer"]} aria-labelledby="timer-title">
        <h2 id="timer-title">Timer</h2>
        <p className={c["empty"]}>No task is left. Add one to go on.</p>
      </section>
    )
  const timed = tide.timed?.id === task.id
  const running = timed && tide.running
  const left = tide.remainingOf(task)
  const digits = countdown(left)
  const slots = slotsOf(task.minutes)
  const minutes = tide.focusedOf(task) / 60
  const punched = punchedOf(minutes)
  return (
    <section
      className={c["timer"]}
      data-running={running ? "" : undefined}
      aria-labelledby="timer-title"
    >
      <h2 id="timer-title">{running ? "Running" : timed ? "Paused" : "Timer"}</h2>
      <p className={c["timerTask"]}>{task.title}</p>
      <div
        className={c["digits"]}
        role="timer"
        aria-label="Time left"
        style={{ "--digits": digits.length } as CSSProperties}
      >
        {digits}
      </div>
      <div className={c["strip"]} aria-hidden="true">
        {Array.from({ length: slots }, (_, slot) => (
          <span key={slot} data-current={slot === punched && !task.done ? "" : undefined}>
            <b data-punched={slot < punched ? "" : undefined} />
          </span>
        ))}
      </div>
      <p className={c["typed"]}>
        {punched} of {slots} slots punched
        <span className={c["nextHole"]}>
          {punched < slots
            ? `Next hole in ${Math.ceil(STEP - (minutes % STEP))}m`
            : "The whole run is punched"}
        </span>
      </p>
      <div className={c["buttons"]}>
        {task.done ? (
          <button type="button" className={c["quiet"]} onClick={() => tide.toggle(task.id)}>
            Reopen
          </button>
        ) : left <= 0 ? (
          <>
            <button type="button" className={c["primary"]} onClick={() => tide.toggle(task.id)}>
              Mark done
            </button>
            <button type="button" className={c["quiet"]} onClick={() => extend(tide, task)}>
              Add 15m
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={c["primary"]}
              onClick={() => (running ? tide.pause() : tide.start(task.id))}
            >
              {running ? "Pause" : timed ? "Resume" : "Start"}
            </button>
            <button type="button" className={c["quiet"]} disabled={!timed} onClick={tide.stop}>
              Stop
            </button>
          </>
        )}
      </div>
    </section>
  )
}

function Selected({ tide, placement, editor }: PanelProps) {
  const task = tide.selected ?? tide.focus
  if (task === undefined) return null
  const elsewhere = tide.timed !== undefined && tide.timed.id !== task.id && !task.done
  return (
    <section className={c["selected"]} aria-labelledby="selected-title">
      <h2 id="selected-title">Selected</h2>
      <p className={c["selectedName"]}>{task.title}</p>
      <p className={c["selectedKind"]}>
        {mark(task.category)}
        {categoryName(task.category)}
      </p>
      <p className={c["typed"]}>
        {task.start === null ? "In the queue" : span(task.start, task.minutes)},{" "}
        {length(task.minutes)}
      </p>
      <div className={c["selectedActions"]}>
        {elsewhere ? (
          <button type="button" onClick={() => tide.start(task.id)}>
            Start this
          </button>
        ) : null}
        <button type="button" onClick={() => tide.toggle(task.id)}>
          {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={() => placement.begin(task.id)}>
          {task.start === null ? "Schedule" : "Move"}
        </button>
        <button type="button" onClick={() => editor.edit(task.id)}>
          Edit
        </button>
        {task.start === null ? null : (
          <button
            type="button"
            onClick={() => {
              tide.unschedule(task.id)
              focusTask(task.id)
            }}
          >
            Queue
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            leaveTask(task.id)
            tide.remove(task.id)
          }}
        >
          Remove
        </button>
      </div>
    </section>
  )
}

/** Punch: the day as a punch card that can be driven from a command line. */
export function Vision() {
  const tide = useTide()
  const editor = useEditor()
  const [view, setView] = useState<View>("day")
  const [phrase, setPhrase] = useState("")
  const command = useRef<HTMLInputElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)

  const placement = usePlacement({
    tide,
    policy: "refuse",
    surface: () => body.current,
    shelf: () => queue.current,
    scroller: () => document.scrollingElement,
    minuteAt: (x, y) => {
      const element = body.current
      if (element === null) return DAY_START
      const box = element.getBoundingClientRect()
      const gutter = Number.parseFloat(getComputedStyle(element).getPropertyValue("--gutter"))
      const row = Math.min(17, Math.max(0, Math.floor(((y - box.top) / box.height) * 18)))
      const across = (x - box.left - gutter) / (box.width - gutter)
      const column = Math.min(3, Math.max(0, Math.floor(across * 4)))
      return DAY_START + row * 60 + column * STEP
    },
    onLift: (_id, via) => {
      if (via === "pointer" && window.innerWidth < 760)
        body.current?.scrollIntoView({ block: "center" })
    },
    onLand: (id, from) => {
      glideFrom(`[data-block="${id}"]`, from, { duration: 150, easing: "steps(3, end)" })
    },
  })
  const { today } = tide
  const panel = { tide, placement, editor }

  return (
    <div className={`${c["theme"]} ${c["page"]}`}>
      <header className={c["top"]}>
        <Console
          tide={tide}
          phrase={phrase}
          setPhrase={setPhrase}
          setView={setView}
          inputRef={command}
        />
        <ToggleGroup
          className={c["views"]}
          aria-label="View"
          value={[view]}
          onValueChange={(value) => {
            const next = value[0]
            if (next === "day" || next === "week") setView(next)
          }}
        >
          <Toggle value="day">Day</Toggle>
          <Toggle value="week">Week</Toggle>
        </ToggleGroup>
        <button type="button" className={c["new"]} onClick={editor.create}>
          New task
        </button>
      </header>

      <main>
        {view === "week" ? (
          <>
            <h1 className={c["hidden"]}>The past week</h1>
            <Week tide={tide} />
          </>
        ) : (
          <div className={c["board"]}>
            <div className={c["left"]}>
              <Queue {...panel} boxRef={queue} />
              <section className={c["commands"]} aria-labelledby="commands-title">
                <h2 id="commands-title">Commands</h2>
                <ul>
                  {EXAMPLES.map((example) => (
                    <li key={example}>
                      <button
                        type="button"
                        onClick={() => {
                          setPhrase(example)
                          command.current?.focus()
                        }}
                      >
                        {example}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <div className={c["middle"]}>
              <div className={c["banner"]}>
                <h1>
                  {TODAY.short} {TODAY.day}
                  <span className={c["hidden"]}> {TODAY.month}</span>
                </h1>
                <dl>
                  <div>
                    <dt>Planned</dt>
                    <dd>{compact(today.planned)}</dd>
                  </div>
                  <div>
                    <dt>Focused</dt>
                    <dd>
                      {compact(today.focused)}
                      <span className={c["hidden"]}>
                        , {percent(today.focused, today.planned)}% of the plan
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt>Done</dt>
                    <dd>
                      {today.done}/{today.tasks.length}
                    </dd>
                  </div>
                </dl>
              </div>
              <section aria-labelledby="card-title">
                <h2 id="card-title" className={c["hidden"]}>
                  Card of the day
                </h2>
                <Card tide={tide} placement={placement} bodyRef={body} />
              </section>
              <LandingControls placement={placement} c={c} />
            </div>
            <div className={c["right"]}>
              <Timer tide={tide} />
              <Selected {...panel} />
            </div>
          </div>
        )}
      </main>

      {placement.placing?.via === "pointer" && placement.task !== undefined ? (
        <div className={c["ghost"]} ref={placement.ghostRef} aria-hidden="true">
          {mark(placement.task.category)}
          <span className={c["taskName"]}>{placement.task.title}</span>
          <span className={c["typed"]}>
            {placement.placing.overShelf && placement.task.start !== null
              ? "To the queue"
              : placement.blocker !== undefined
                ? "Taken"
                : placement.placing.start === null
                  ? `${placement.task.minutes}m`
                  : clock(placement.placing.start)}
          </span>
        </div>
      ) : null}
      <TaskDialog tide={tide} editor={editor} c={c} mark={mark} shelf={SHELF} />
    </div>
  )
}
