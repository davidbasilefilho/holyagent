"use client"

import { Button } from "@base-ui/react/button"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCalendarPlus,
  IconCheck,
  IconClock,
  IconFocusCentered,
  IconInbox,
  IconPlayerStopFilled,
  IconPlus,
  IconTable,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { CATEGORIES, categoryOf, TODAY, WEEK } from "../../tide/data"
import {
  type CategoryId,
  DAY_END,
  DAY_START,
  formatClock,
  formatLength,
  formatSpan,
  formatTime,
  formatTimePadded,
  HOURS,
  leftOf,
  pastTotals,
  shareOf,
  totalsOf,
} from "../../tide/model"
import { cx, FastForward, Hidden, Messages, PlacingBar, TaskEditor } from "../../tide/parts"
import { isInside, type TaskDrag, useTaskDrag } from "../../tide/use-drag"
import { focusAction, taskActions, type Tide, useTide } from "../../tide/use-tide"

import styles from "./grid.module.css"

type Tab = "inbox" | "day" | "focus" | "week"

const TABS = [
  { id: "inbox", name: "Inbox", icon: IconInbox },
  { id: "day", name: "Day", icon: IconClock },
  { id: "focus", name: "Focus", icon: IconFocusCentered },
  { id: "week", name: "Week", icon: IconTable },
] as const satisfies ReadonlyArray<{ id: Tab; name: string; icon: unknown }>

const place = (start: number, minutes: number) =>
  ({ "--start": start - DAY_START, "--length": minutes }) as CSSProperties

/** A category's muted square; its name always stands beside it or in the control's name. */
const Square = ({ category }: { readonly category: CategoryId }) => (
  <span className={styles["square"]} data-category={category} aria-hidden="true" />
)

export function Grid() {
  const tide = useTide()
  const { store, state } = tide
  const [tab, setTab] = useState<Tab>("day")
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLOListElement>(null)
  const inbox = useRef<HTMLElement>(null)

  const locate = (x: number, y: number) => {
    if (!isInside(scroller.current, x, y) || track.current === null) return null
    const box = track.current.getBoundingClientRect()
    return DAY_START + ((y - box.top) / box.height) * (DAY_END - DAY_START)
  }
  const drag = useTaskDrag(store, {
    locate,
    overShelf: (x, y) => isInside(inbox.current, x, y),
    scroller: () => scroller.current,
    axis: "y",
    onLift: () => setTab("day"),
    settle: { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" },
  })

  /** Brings the present moment a third of the way down the timeline. */
  const showNow = (behavior: ScrollBehavior) => {
    const element = scroller.current
    if (element === null) return
    const minute = store.getState().now / 60 - DAY_START
    const hour = element.scrollHeight / HOURS.length
    // Stops at a whole hour, so that no hour is cut at the top.
    const top = (minute / 60) * hour - element.clientHeight * 0.36
    element.scrollTo({ top: Math.round(top / hour) * hour, behavior })
  }
  useEffect(() => {
    showNow("instant")
    // Only as the page opens: from then on the person decides what is in view.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  const totals = totalsOf(state.tasks)
  const week = tab === "week"
  const smooth = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"

  return (
    <div className={cx(styles["theme"], styles["root"])} data-tab={tab}>
      <header className={styles["header"]}>
        <h1 className={styles["date"]}>
          {TODAY.weekday} {TODAY.date}
          <span>
            {TODAY.month} {TODAY.year}
          </span>
        </h1>
        <dl className={styles["totals"]}>
          <div>
            <dt>Planned</dt>
            <dd>{formatLength(totals.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{formatLength(Math.floor(totals.focused))}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {totals.done} of {totals.count}
            </dd>
          </div>
        </dl>
        <ToggleGroup
          aria-label="View"
          className={styles["views"]}
          value={[week ? "week" : "day"]}
          onValueChange={([value]) => {
            if (value !== undefined) setTab(value === "week" ? "week" : "day")
          }}
        >
          <Toggle value="day">Day</Toggle>
          <Toggle value="week">Week</Toggle>
        </ToggleGroup>
      </header>

      <main className={styles["main"]}>
        <div className={styles["day"]} hidden={week}>
          <Inbox tide={tide} drag={drag} sectionRef={inbox} onSchedule={() => setTab("day")} />
          <section className={styles["timeline"]} aria-labelledby="grid-day">
            <div className={styles["heading"]}>
              <h2 id="grid-day">Day</h2>
              <Button className={styles["quiet"]} onClick={() => showNow(smooth())}>
                Now <span className={styles["mono"]}>{formatTime(state.now / 60)}</span>
              </Button>
            </div>
            <div className={styles["scroller"]} ref={scroller}>
              <div className={styles["hours"]}>
                {HOURS.map((hour) => (
                  <span key={hour} className={styles["hour"]} style={place(hour * 60, 60)}>
                    {formatTimePadded(hour * 60)}
                  </span>
                ))}
                {state.sessions.map((session, index) => (
                  <span
                    key={`${session.taskId}-${session.from}`}
                    className={styles["session"]}
                    data-live={state.timer !== null && index === state.sessions.length - 1}
                    style={place(session.from / 60, (session.to - session.from) / 60)}
                  />
                ))}
                <span
                  className={styles["now"]}
                  data-live={tide.isRunning}
                  style={place(state.now / 60, 0)}
                />
                <Track tide={tide} drag={drag} trackRef={track} />
              </div>
            </div>
            <PlacingBar tide={tide} drag={drag} locate={locate} skin={styles} />
          </section>
          <Focus tide={tide} onMove={() => setTab("day")} />
        </div>
        {week ? <Week /> : null}
      </main>

      <LiveStrip tide={tide} onOpen={() => setTab("focus")} />
      <nav className={styles["tabs"]} aria-label="Parts of the day">
        {TABS.map(({ id, name, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? "page" : undefined}
            onClick={() => setTab(id)}
          >
            <Icon size={20} stroke={1.75} aria-hidden="true" />
            {name}
          </button>
        ))}
      </nav>

      {tide.held?.mode === "pointer" ? (
        <div className={styles["ghost"]} ref={drag.ghostRef} aria-hidden="true">
          <Square category={tide.held.task.category} />
          <span>{tide.held.task.title}</span>
          <span className={styles["mono"]}>
            {tide.held.start === null
              ? formatLength(tide.held.task.minutes)
              : formatTime(tide.held.start)}
          </span>
        </div>
      ) : null}
      <TaskEditor
        tide={tide}
        skin={styles}
        mark={(category) => <Square category={category} />}
        waitingName="In the inbox"
      />
      <Messages tide={tide} skin={styles} />
    </div>
  )
}

function Inbox({
  tide,
  drag,
  sectionRef,
  onSchedule,
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly sectionRef: React.RefObject<HTMLElement | null>
  readonly onSchedule: () => void
}) {
  const { store, state, waiting, held } = tide
  const open = waiting.filter((task) => !task.done).length
  return (
    <section
      className={styles["inbox"]}
      aria-labelledby="grid-inbox"
      ref={sectionRef}
      data-target={held?.mode === "pointer" && held.task.start !== null}
    >
      <div className={styles["heading"]}>
        <h2 id="grid-inbox">
          Inbox <span>{open}</span>
        </h2>
        <Button
          className={styles["quiet"]}
          data-fallback-focus=""
          onClick={() => store.openEditor(null)}
        >
          <IconPlus size={16} aria-hidden="true" />
          Add task
        </Button>
      </div>
      <ul className={styles["rows"]}>
        {waiting.map((task) => (
          <li
            key={task.id}
            className={styles["row"]}
            data-task-el={task.id}
            data-held={held?.task.id === task.id ? held.mode : undefined}
            data-selected={state.selectedId === task.id}
            data-done={task.done}
            onPointerDown={drag.lift(task)}
          >
            <button
              type="button"
              data-task-button=""
              aria-pressed={state.selectedId === task.id}
              onClick={() => store.select(task.id)}
            >
              <Square category={task.category} />
              <Hidden>{categoryOf(task.category).name}: </Hidden>
              <span className={styles["name"]}>{task.title}</span>
              <span className={styles["length"]}>{formatLength(task.minutes)}</span>
            </button>
            {task.done ? (
              <span className={styles["tick"]}>
                <IconCheck size={18} aria-hidden="true" />
                <Hidden>Done</Hidden>
              </span>
            ) : (
              <Button
                className={styles["icon"]}
                data-no-drag=""
                aria-label={`Schedule ${task.title}`}
                title="Schedule"
                onClick={() => {
                  onSchedule()
                  store.pickUp(task.id, "keys")
                }}
              >
                <IconCalendarPlus size={18} stroke={1.75} aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {waiting.length === 0 ? (
        <p className={styles["empty"]}>
          Nothing is waiting. Add a task, or drag one here from the day.
        </p>
      ) : null}
    </section>
  )
}

function Track({
  tide,
  drag,
  trackRef,
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly trackRef: React.RefObject<HTMLOListElement | null>
}) {
  const { store, state, agenda, held } = tide
  return (
    <ol className={styles["track"]} ref={trackRef} aria-label="Scheduled tasks">
      {agenda.map((task) => {
        const live = state.timer?.taskId === task.id
        return (
          <li
            key={task.id}
            className={styles["block"]}
            style={place(task.start, task.minutes)}
            data-task-el={task.id}
            data-held={held?.task.id === task.id ? held.mode : undefined}
            data-selected={state.selectedId === task.id}
            data-done={task.done}
            data-live={live}
            data-short={task.minutes < 30}
            onPointerDown={drag.lift(task)}
          >
            <button
              type="button"
              data-task-button=""
              aria-pressed={state.selectedId === task.id}
              onClick={() => store.select(task.id)}
            >
              <Square category={task.category} />
              <Hidden>{categoryOf(task.category).name}: </Hidden>
              <span className={styles["name"]}>{task.title}</span>
              {task.done ? (
                <span className={styles["tick"]}>
                  <IconCheck size={14} aria-hidden="true" />
                  <Hidden>Done</Hidden>
                </span>
              ) : null}
              <span className={styles["span"]}>{formatSpan(task.start, task.minutes)}</span>
            </button>
            <span className={styles["band"]} style={{ scale: `1 ${shareOf(task)}` }} />
          </li>
        )
      })}
      {held === undefined || held.start === null ? null : (
        <li
          className={styles["preview"]}
          data-preview=""
          data-overlap={held.overlap !== undefined}
          style={place(held.start, held.task.minutes)}
          aria-hidden="true"
        >
          <span>{formatTimePadded(held.start)}</span>
          {held.overlap !== undefined && <em>Overlaps {held.overlap.title}</em>}
        </li>
      )}
    </ol>
  )
}

function Focus({ tide, onMove }: { readonly tide: Tide; readonly onMove: () => void }) {
  const { store, state, focus, selected } = tide
  const main = useRef<HTMLButtonElement>(null)
  const action = focusAction(store, state, focus)
  const live = state.timer !== null
  const shown = selected ?? focus
  return (
    <section className={styles["focus"]} aria-labelledby="grid-focus">
      <div className={styles["heading"]}>
        <h2 id="grid-focus">Focus</h2>
        <FastForward tide={tide} className={styles["quiet"]} />
      </div>
      <p className={styles["focusTitle"]}>{focus?.title ?? "No task chosen"}</p>
      <p className={styles["focusMeta"]}>
        {focus === undefined
          ? "Choose a task in the inbox or on the day."
          : focus.start === null
            ? `${formatLength(focus.minutes)}, goes on the day when you start`
            : `${formatSpan(focus.start, focus.minutes)}, ${formatLength(focus.minutes)}`}
      </p>
      <p className={styles["timer"]} role="timer" aria-label="Time left" data-live={live}>
        {formatClock(focus === undefined ? 0 : leftOf(focus))}
      </p>
      <div className={styles["progress"]} data-live={live} aria-hidden="true">
        <span key={focus?.id} style={{ scale: `${focus === undefined ? 0 : shareOf(focus)} 1` }} />
      </div>
      <p className={styles["focusMeta"]}>
        {focus === undefined
          ? ""
          : `${formatLength(Math.floor(focus.focused / 60))} focused of ${formatLength(focus.minutes)}`}
      </p>
      <div className={styles["controls"]}>
        <Button
          ref={main}
          className={styles["primary"]}
          disabled={action.disabled}
          onClick={action.run}
        >
          <action.icon size={18} aria-hidden="true" />
          {action.label}
        </Button>
        <Button
          className={styles["outline"]}
          disabled={!live}
          focusableWhenDisabled
          onClick={() => {
            store.stop()
            main.current?.focus()
          }}
        >
          <IconPlayerStopFilled size={18} aria-hidden="true" />
          Stop
        </Button>
      </div>

      {shown === undefined ? null : (
        <div className={styles["task"]}>
          <div className={styles["heading"]}>
            <h2>Task</h2>
          </div>
          <p className={styles["taskName"]}>
            {shown.id === focus?.id ? null : shown.title}
            <span>
              <Square category={shown.category} />
              {categoryOf(shown.category).name}
            </span>
          </p>
          <ul className={styles["actions"]}>
            {taskActions(store, state, shown, "Back to inbox")
              .filter(({ key }) => key !== "focus" || shown.id !== focus?.id)
              .map(({ key, label, icon: Icon, run }) => (
                <li key={key}>
                  <Button
                    onClick={() => {
                      if (key === "place") onMove()
                      run()
                    }}
                  >
                    <Icon size={18} stroke={1.75} aria-hidden="true" />
                    {label}
                  </Button>
                </li>
              ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/** On a phone, the timer and its button stay in view above the tabs. */
function LiveStrip({ tide, onOpen }: { readonly tide: Tide; readonly onOpen: () => void }) {
  const { store, state, focus } = tide
  const action = focusAction(store, state, focus)
  return (
    <aside className={styles["strip"]} aria-label="Focus timer">
      <button type="button" className={styles["stripTask"]} onClick={onOpen}>
        <span className={styles["mono"]}>
          {formatClock(focus === undefined ? 0 : leftOf(focus))}
        </span>
        <span className={styles["name"]}>{focus?.title ?? "No task chosen"}</span>
        <Hidden>, open the focus panel</Hidden>
      </button>
      <Button className={styles["primary"]} disabled={action.disabled} onClick={action.run}>
        {action.label}
      </Button>
    </aside>
  )
}

const WEEK_TASKS = WEEK.flatMap((day) => day.tasks)
const WEEK_TOTALS = pastTotals(WEEK_TASKS)
const MOST_PLANNED = Math.max(...WEEK.map((day) => pastTotals(day.tasks).planned))
const BY_CATEGORY = CATEGORIES.map((category) => ({
  ...category,
  focused: pastTotals(WEEK_TASKS.filter((task) => task.category === category.id)).focused,
})).toSorted((a, b) => b.focused - a.focused)

function Week() {
  const [open, setOpen] = useState(3)
  const day = WEEK[open]
  return (
    <div className={styles["week"]}>
      <section aria-labelledby="grid-week">
        <div className={styles["heading"]}>
          <h2 id="grid-week">Last week, 14 to 20 December</h2>
          <p className={styles["key"]}>
            <span data-kind="focused" /> Focused <span data-kind="planned" /> Planned
          </p>
        </div>
        <table className={styles["table"]}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles["barCell"]}>
                Focused of planned
              </th>
              <th scope="col">Focused</th>
              <th scope="col">Planned</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {WEEK.map((entry, index) => {
              const totals = pastTotals(entry.tasks)
              return (
                <tr key={entry.date} data-open={index === open}>
                  <th scope="row">
                    <button
                      type="button"
                      aria-pressed={index === open}
                      onClick={() => setOpen(index)}
                    >
                      <span className={styles["long"]}>{entry.weekday}</span>
                      <span className={styles["brief"]}>{entry.short}</span>{" "}
                      <span className={styles["dayDate"]}>{entry.date}</span>
                    </button>
                  </th>
                  <td className={styles["barCell"]}>
                    <span
                      className={styles["bar"]}
                      style={
                        {
                          "--planned": totals.planned / MOST_PLANNED,
                          "--share": totals.share,
                          "--row": index,
                        } as CSSProperties
                      }
                    >
                      <span />
                    </span>
                    <Hidden>{Math.round(totals.share * 100)} percent</Hidden>
                  </td>
                  <td>{formatLength(totals.focused)}</td>
                  <td>{formatLength(totals.planned)}</td>
                  <td>
                    {totals.done} of {totals.count}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td className={styles["barCell"]}>
                {Math.round(WEEK_TOTALS.share * 100)}% of the plan
              </td>
              <td>{formatLength(WEEK_TOTALS.focused)}</td>
              <td>{formatLength(WEEK_TOTALS.planned)}</td>
              <td>
                {WEEK_TOTALS.done} of {WEEK_TOTALS.count}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <div className={styles["weekSide"]}>
        <section aria-labelledby="grid-where">
          <div className={styles["heading"]}>
            <h2 id="grid-where">Where the focus went</h2>
          </div>
          <ul className={styles["where"]}>
            {BY_CATEGORY.map((category) => (
              <li key={category.id}>
                <Square category={category.id} />
                <span>{category.name}</span>
                <span>{formatLength(category.focused)}</span>
                <span>{Math.round((category.focused / WEEK_TOTALS.focused) * 100)}%</span>
              </li>
            ))}
          </ul>
        </section>
        {day === undefined ? null : (
          <section aria-labelledby="grid-tasks">
            <div className={styles["heading"]}>
              <h2 id="grid-tasks">
                {day.weekday} {day.date}
              </h2>
            </div>
            <ul className={styles["where"]}>
              {day.tasks.map((task) => (
                <li key={task.title} data-open={!task.done}>
                  <Square category={task.category} />
                  <span>{task.title}</span>
                  <span>{formatLength(task.focused)}</span>
                  <span>{task.done ? "Done" : "Open"}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}
