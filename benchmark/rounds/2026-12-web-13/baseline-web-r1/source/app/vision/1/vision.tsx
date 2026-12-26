"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCheck } from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import {
  type CategoryId,
  categoryName,
  DAY_END,
  DAY_START,
  HOURS,
  type Task,
  TODAY,
} from "../../tide/data"
import {
  type EditorState,
  LandingControls,
  LandingHandle,
  Notices,
  TaskDialog,
  TaskMenu,
  useEditor,
} from "../../tide/parts"
import {
  focusTask,
  glideFrom,
  type Placement,
  prefersStill,
  usePlacement,
} from "../../tide/placement"
import { extend, type Tide, useTide } from "../../tide/store"
import { clock, countdown, length, percent, share, span } from "../../tide/time"
import { Week } from "./week"

import c from "./vision.module.css"

type Tab = "inbox" | "day" | "focus" | "week"

const TABS: ReadonlyArray<{ readonly id: Tab; readonly name: string }> = [
  { id: "inbox", name: "Inbox" },
  { id: "day", name: "Day" },
  { id: "focus", name: "Focus" },
  { id: "week", name: "Week" },
]

/** Pixels to a minute of the timeline: a quarter of an hour is a row of 24 px. */
const SCALE = 1.6
const SHELF = "the inbox"

const mark = (category: CategoryId) => (
  <span className={c["square"]} data-category={category} aria-hidden="true" />
)

/** Where the timeline is scrolled to, to show the present with what led up to it. */
const before = (minute: number) => Math.max(0, (minute - DAY_START) * SCALE - 116)

const place = (start: number, minutes: number): CSSProperties => ({
  top: (start - DAY_START) * SCALE,
  height: minutes * SCALE,
})

interface RowProps {
  readonly tide: Tide
  readonly placement: Placement
  readonly editor: EditorState
  readonly onStart: (id: string) => void
}

function Done({ tide, task }: { readonly tide: Tide; readonly task: Task }) {
  return (
    <Checkbox.Root
      className={c["check"]}
      checked={task.done}
      onCheckedChange={() => tide.toggle(task.id)}
      aria-label={`${task.title} is done`}
      data-no-drag=""
    >
      <span className={c["checkBox"]}>
        <Checkbox.Indicator>
          <IconCheck aria-hidden="true" size={14} stroke={3} />
        </Checkbox.Indicator>
      </span>
    </Checkbox.Root>
  )
}

function Inbox({
  tide,
  placement,
  editor,
  onStart,
  boxRef,
}: RowProps & { readonly boxRef: React.RefObject<HTMLElement | null> }) {
  const { waiting } = tide
  const open = waiting.filter((task) => !task.done)
  return (
    <section
      ref={boxRef}
      className={c["column"]}
      data-column="inbox"
      data-over={placement.placing?.overShelf ? "" : undefined}
      aria-labelledby="inbox-title"
    >
      <header className={c["columnHead"]}>
        <h2 id="inbox-title">Inbox</h2>
        <p>{length(open.reduce((sum, task) => sum + task.minutes, 0))} waiting</p>
      </header>
      <div className={c["scroll"]}>
        {waiting.length === 0 ? (
          <p className={c["empty"]}>
            The inbox is empty. Everything you wrote down is on the timeline.
          </p>
        ) : (
          <ul className={c["inbox"]}>
            {waiting.map((task) => (
              <li
                key={task.id}
                className={c["waiting"]}
                data-drag=""
                data-block={task.id}
                data-done={task.done ? "" : undefined}
                data-held={placement.placing?.id === task.id ? "" : undefined}
                onPointerDown={placement.lift(task.id)}
              >
                <Done tide={tide} task={task} />
                <button
                  type="button"
                  className={c["name"]}
                  data-focus={task.id}
                  aria-pressed={(tide.selected ?? tide.focus)?.id === task.id}
                  onClick={() => tide.select(task.id)}
                >
                  <span className={c["title"]}>{task.title}</span>
                  <span className={c["meta"]}>
                    {mark(task.category)}
                    {categoryName(task.category)}, {length(task.minutes)}
                  </span>
                </button>
                <TaskMenu
                  tide={tide}
                  task={task}
                  placement={placement}
                  editor={editor}
                  c={c}
                  shelf={SHELF}
                  onStart={onStart}
                />
              </li>
            ))}
          </ul>
        )}
        <p className={c["hint"]}>Drag a task onto the day, or choose Schedule in its menu.</p>
      </div>
    </section>
  )
}

function Day({
  tide,
  placement,
  editor,
  onStart,
  scrollRef,
  dayRef,
  onNow,
}: RowProps & {
  readonly scrollRef: React.RefObject<HTMLDivElement | null>
  readonly dayRef: React.RefObject<HTMLDivElement | null>
  readonly onNow: () => void
}) {
  const { placing, task: held } = placement
  return (
    <section className={c["column"]} data-column="day" aria-labelledby="day-title">
      <header className={c["columnHead"]}>
        <h2 id="day-title">Day</h2>
        <button type="button" className={c["textButton"]} onClick={onNow}>
          Go to now, <span className={c["mono"]}>{clock(tide.minute)}</span>
        </button>
      </header>
      <div className={c["scroll"]} ref={scrollRef} data-timeline="">
        <div className={c["day"]} ref={dayRef} style={{ height: (DAY_END - DAY_START) * SCALE }}>
          <div className={c["hours"]} aria-hidden="true">
            {HOURS.map((hour) => (
              <span key={hour} style={{ top: (hour * 60 - DAY_START) * SCALE }}>
                {clock(hour * 60)}
              </span>
            ))}
          </div>
          <span className={c["anchor"]} style={{ top: before(tide.minute) }} />
          <div
            className={c["now"]}
            data-running={tide.running ? "" : undefined}
            style={{ top: (tide.minute - DAY_START) * SCALE }}
          >
            <span>{clock(tide.minute)}</span>
          </div>
          <ol className={c["tasks"]}>
            {tide.scheduled.map((task) => {
              const timed = tide.timed?.id === task.id
              return (
                <li
                  key={task.id}
                  className={c["task"]}
                  style={place(task.start, task.minutes)}
                  data-drag=""
                  data-block={task.id}
                  data-short={task.minutes <= 15 ? "" : undefined}
                  data-done={task.done ? "" : undefined}
                  data-selected={(tide.selected ?? tide.focus)?.id === task.id ? "" : undefined}
                  data-held={placing?.id === task.id ? "" : undefined}
                  onPointerDown={placement.lift(task.id)}
                >
                  <span className={c["planned"]} aria-hidden="true">
                    <span
                      className={c["band"]}
                      data-timed={timed ? "" : undefined}
                      style={{ scale: `1 ${share(tide.focusedOf(task) / 60, task.minutes)}` }}
                    />
                  </span>
                  <Done tide={tide} task={task} />
                  <button
                    type="button"
                    className={c["name"]}
                    data-focus={task.id}
                    aria-pressed={(tide.selected ?? tide.focus)?.id === task.id}
                    onClick={() => tide.select(task.id)}
                  >
                    <span className={c["title"]}>{task.title}</span>
                    <span className={c["meta"]}>
                      {mark(task.category)}
                      <span>{categoryName(task.category)}</span>
                      <span className={c["mono"]}>{span(task.start, task.minutes)}</span>
                    </span>
                  </button>
                  <TaskMenu
                    tide={tide}
                    task={task}
                    placement={placement}
                    editor={editor}
                    c={c}
                    shelf={SHELF}
                    onStart={onStart}
                  />
                </li>
              )
            })}
          </ol>
          {held !== undefined && placing !== null && placing.start !== null ? (
            placing.via === "keys" ? (
              <LandingHandle
                placement={placement}
                className={c["slot"]}
                style={place(placing.start, held.minutes)}
              >
                <span className={c["mono"]}>{placement.label}</span>
              </LandingHandle>
            ) : (
              <div className={c["slot"]} style={place(placing.start, held.minutes)}>
                <span className={c["mono"]}>{placement.label}</span>
              </div>
            )
          ) : null}
        </div>
      </div>
      <LandingControls placement={placement} c={c} />
    </section>
  )
}

function Focus({ tide, placement, editor, onStart }: RowProps) {
  const task = tide.focus
  const timed = task !== undefined && tide.timed?.id === task.id
  const left = task === undefined ? 0 : tide.remainingOf(task)
  const digits = countdown(left)
  const upcoming = tide.scheduled
    .filter((other) => !other.done && other.id !== task?.id && other.start * 60 > tide.now)
    .slice(0, 3)
  return (
    <section className={c["column"]} data-column="focus" aria-labelledby="focus-title">
      <header className={c["columnHead"]}>
        <h2 id="focus-title">Focus</h2>
        <p>{timed ? (tide.running ? "Running" : "Paused") : "Not running"}</p>
      </header>
      <div className={c["scroll"]}>
        {task === undefined ? (
          <p className={c["empty"]}>Nothing is left to focus on. Add a task to go on.</p>
        ) : (
          <>
            <div className={c["focusName"]}>
              <h3 tabIndex={-1} data-focus={task.id}>
                {task.title}
              </h3>
              <TaskMenu
                tide={tide}
                task={task}
                placement={placement}
                editor={editor}
                c={c}
                shelf={SHELF}
                onStart={onStart}
              />
            </div>
            <p className={c["meta"]}>
              {mark(task.category)}
              <span>{categoryName(task.category)}</span>
              {task.start === null ? (
                <span>not scheduled</span>
              ) : (
                <span className={c["mono"]}>{span(task.start, task.minutes)}</span>
              )}
            </p>
            <div
              className={c["timer"]}
              role="timer"
              aria-label="Time left"
              data-running={timed && tide.running ? "" : undefined}
              style={{ "--digits": digits.length } as CSSProperties}
            >
              {digits}
            </div>
            <div className={c["progress"]} aria-hidden="true">
              <span
                data-timed={timed ? "" : undefined}
                style={{ scale: `${share(tide.focusedOf(task) / 60, task.minutes)} 1` }}
              />
            </div>
            <p className={c["focusNote"]}>
              {length(Math.floor(tide.focusedOf(task) / 60))} of {length(task.minutes)} focused
              {timed && tide.running ? (
                <>
                  , ends <span className={c["mono"]}>{clock((tide.now + left) / 60)}</span>
                </>
              ) : null}
            </p>
            <div className={c["controls"]}>
              {task.done ? (
                <button type="button" className={c["quiet"]} onClick={() => tide.toggle(task.id)}>
                  Reopen
                </button>
              ) : left <= 0 ? (
                <>
                  <button
                    type="button"
                    className={c["primary"]}
                    onClick={() => tide.toggle(task.id)}
                  >
                    Mark done
                  </button>
                  <button type="button" className={c["quiet"]} onClick={() => extend(tide, task)}>
                    Add 15 min
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className={c["primary"]}
                    onClick={() => (timed && tide.running ? tide.pause() : tide.start(task.id))}
                  >
                    {timed ? (tide.running ? "Pause" : "Resume") : "Start focus"}
                  </button>
                  <button
                    type="button"
                    className={c["quiet"]}
                    disabled={!timed}
                    onClick={tide.stop}
                  >
                    Stop
                  </button>
                </>
              )}
            </div>
          </>
        )}
        <dl className={c["totals"]}>
          <div>
            <dt>Planned today</dt>
            <dd>{length(tide.today.planned)}</dd>
          </div>
          <div>
            <dt>Focused so far</dt>
            <dd>
              {length(tide.today.focused)}, {percent(tide.today.focused, tide.today.planned)}%
            </dd>
          </div>
          <div>
            <dt>Tasks done</dt>
            <dd>
              {tide.today.done} of {tide.today.tasks.length}
            </dd>
          </div>
        </dl>
        {upcoming.length === 0 ? null : (
          <>
            <h3 className={c["subhead"]}>Next</h3>
            <ul className={c["next"]}>
              {upcoming.map((other) => (
                <li key={other.id}>
                  <span className={c["mono"]}>{clock(other.start)}</span>
                  {other.title}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  )
}

/** Grid: the day as a page set in the Swiss manner. */
export function Vision() {
  const tide = useTide()
  const editor = useEditor()
  const [tab, setTab] = useState<Tab>("day")
  const scroller = useRef<HTMLDivElement>(null)
  const day = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)

  const placement = usePlacement({
    tide,
    policy: "nearest",
    surface: () => scroller.current,
    shelf: () => inbox.current,
    scroller: () => scroller.current,
    minuteAt: (_x, y) => DAY_START + (y - (day.current?.getBoundingClientRect().top ?? 0)) / SCALE,
    onLift: () => setTab("day"),
    onLand: (id, from) => {
      glideFrom(`[data-block="${id}"]`, from, { duration: 170, easing: "cubic-bezier(0,0,.2,1)" })
    },
  })

  const goToNow = (behavior: ScrollBehavior) => {
    const box = scroller.current
    if (box === null) return
    box.scrollTo({ top: before(tide.minute), behavior: prefersStill() ? "auto" : behavior })
  }

  // The style sheet opens the timeline at the present; this does it where a browser cannot.
  useEffect(() => {
    if (tab === "day" && scroller.current?.scrollTop === 0) goToNow("auto")
    // Only when the day comes into view, not with every tick of the clock.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [tab])

  const start = (id: string) => {
    setTab("focus")
    focusTask(id)
  }
  const row = { tide, placement, editor, onStart: start }

  return (
    <div className={`${c["theme"]} ${c["page"]}`} data-tab={tab}>
      <header className={c["head"]}>
        <h1>
          {TODAY.weekday} {TODAY.day}
          <span>
            {TODAY.month} {TODAY.year}
          </span>
        </h1>
        <div className={c["tools"]}>
          <ToggleGroup
            className={c["views"]}
            aria-label="View"
            value={[tab === "week" ? "week" : "day"]}
            onValueChange={(value) => {
              const next = value[0]
              if (next === "week" || next === "day") setTab(next)
            }}
          >
            <Toggle value="day">Day</Toggle>
            <Toggle value="week">Week</Toggle>
          </ToggleGroup>
          <button type="button" className={c["quiet"]} onClick={editor.create}>
            New task
          </button>
        </div>
      </header>

      <main className={c["main"]}>
        <h2 className={c["hidden"]}>{tab === "week" ? "Past seven days" : "Today"}</h2>
        {tab === "week" ? (
          <Week tide={tide} mark={mark} />
        ) : (
          <div className={c["columns"]}>
            <Inbox {...row} boxRef={inbox} />
            <Day {...row} scrollRef={scroller} dayRef={day} onNow={() => goToNow("smooth")} />
            <Focus {...row} />
          </div>
        )}
      </main>

      <nav className={c["tabs"]} aria-label="Sections">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={tab === item.id ? "page" : undefined}
            onClick={() => setTab(item.id)}
          >
            {item.name}
            {item.id === "focus" && tide.timed !== undefined ? (
              <span className={c["mono"]}>{countdown(tide.remainingOf(tide.timed))}</span>
            ) : null}
          </button>
        ))}
      </nav>

      {placement.placing?.via === "pointer" && placement.task !== undefined ? (
        <div className={c["ghost"]} ref={placement.ghostRef} aria-hidden="true">
          {mark(placement.task.category)}
          <span>{placement.task.title}</span>
          <span className={c["ghostNote"]}>
            {placement.placing.overShelf && placement.task.start !== null
              ? `Back to ${SHELF}`
              : placement.label || length(placement.task.minutes)}
          </span>
        </div>
      ) : null}
      <Notices tide={tide} c={c} />
      <TaskDialog tide={tide} editor={editor} c={c} mark={mark} shelf={SHELF} />
    </div>
  )
}
