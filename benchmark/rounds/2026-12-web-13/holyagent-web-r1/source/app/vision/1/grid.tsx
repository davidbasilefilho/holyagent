"use client"

import { ContextMenu } from "@base-ui/react/context-menu"
import { Menu } from "@base-ui/react/menu"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconArrowBackUp,
  IconArrowDown,
  IconArrowsMove,
  IconArrowUp,
  IconCalendarPlus,
  IconCalendarWeek,
  IconCheck,
  IconDots,
  IconInbox,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTimeline,
  IconTrash,
} from "@tabler/icons-react"
import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react"

import {
  type Category,
  CATEGORY_NAME,
  focusByCategory,
  pastWeek,
  type Task,
  weekTotals,
} from "../../tide/data"
import { focusTask, type PlacingApi, prefersReducedMotion, usePlacing } from "../../tide/placing"
import { IconButton, PlacingBar, Sr, useRoot } from "../../tide/stage"
import { dayTotals, progress, remaining, type Tide, useTide } from "../../tide/store"
import { type Editor, TaskDialog, useEditor } from "../../tide/task-dialog"
import {
  clock,
  countdown,
  DAY_END,
  dayAndMonthShort,
  hoursFrom,
  length,
  monthAndYear,
  span,
  weekday,
} from "../../tide/time"
import { useMedia } from "../../tide/use-media"

/** The height of an hour on the timeline, in pixels: a quarter hour is one line of text, and on a
 * phone it is also tall enough to tap. */
const HOUR = 72
const HOUR_NARROW = 104

const Square = ({ category }: { readonly category: Category }) => (
  <span className="square" data-kind={category} aria-hidden="true" />
)

/** Holding a finger on a task lifts it, so the menu a long press would open stays shut. */
const unlessLifted =
  (api: PlacingApi) => (open: boolean, details: { readonly cancel: () => void }) => {
    if (open && api.placing) details.cancel()
  }

type Pane = "inbox" | "day" | "focus" | "week"

interface Parts {
  readonly tide: Tide
  readonly api: PlacingApi
  readonly editor: Editor
}

/** What can be done to a task, as the items of a menu. */
function TaskActions({ task, tide, api, editor }: Parts & { readonly task: Task }) {
  const root = useRoot()
  const running = tide.active?.id === task.id && tide.phase === "running"
  return (
    <>
      {running ? (
        <Menu.Item className="menu-item" onClick={tide.pause}>
          <IconPlayerPauseFilled size={16} aria-hidden="true" /> Pause focus
        </Menu.Item>
      ) : (
        <Menu.Item className="menu-item" onClick={() => tide.start(task.id)}>
          <IconPlayerPlayFilled size={16} aria-hidden="true" /> Start focus
        </Menu.Item>
      )}
      <Menu.Item className="menu-item" onClick={() => tide.toggleDone(task.id)}>
        <IconCheck size={16} aria-hidden="true" /> {task.done ? "Mark as open" : "Mark as done"}
      </Menu.Item>
      <Menu.Separator className="menu-rule" />
      <Menu.Item className="menu-item" onClick={() => api.begin(task)}>
        {task.start === null ? (
          <IconCalendarPlus size={16} aria-hidden="true" />
        ) : (
          <IconArrowsMove size={16} aria-hidden="true" />
        )}
        {task.start === null ? "Schedule" : "Move"}
      </Menu.Item>
      {task.start !== null && (
        <Menu.Item
          className="menu-item"
          onClick={() => {
            tide.unschedule(task.id)
            focusTask(root.current, task.id)
          }}
        >
          <IconArrowBackUp size={16} aria-hidden="true" /> Back to inbox
        </Menu.Item>
      )}
      <Menu.Item className="menu-item" onClick={() => editor.edit(task)}>
        <IconPencil size={16} aria-hidden="true" /> Edit
      </Menu.Item>
      <Menu.Item
        className="menu-item"
        onClick={() => {
          tide.remove(task.id)
          focusTask(root.current, task.id)
        }}
      >
        <IconTrash size={16} aria-hidden="true" /> Remove
      </Menu.Item>
    </>
  )
}

const MenuShell = ({ children }: { readonly children: ReactNode }) => {
  const root = useRoot()
  return (
    <Menu.Portal container={root}>
      <Menu.Positioner className="layer" sideOffset={4} align="start">
        <Menu.Popup className="menu">{children}</Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  )
}

const ContextShell = ({ children }: { readonly children: ReactNode }) => {
  const root = useRoot()
  return (
    <ContextMenu.Portal container={root}>
      <ContextMenu.Positioner className="layer">
        <ContextMenu.Popup className="menu">{children}</ContextMenu.Popup>
      </ContextMenu.Positioner>
    </ContextMenu.Portal>
  )
}

function Inbox({
  tide,
  api,
  editor,
  listRef,
}: Parts & { readonly listRef: RefObject<HTMLElement | null> }) {
  const lifted = api.placing?.by === "pointer" ? api.placing.task.id : null
  return (
    <section
      className="column inbox"
      ref={listRef}
      aria-labelledby="inbox-title"
      data-over={api.placing?.overList ? "" : undefined}
    >
      <header className="column-head">
        <h2 id="inbox-title">Inbox</h2>
        <span className="quiet">{tide.waiting.length}</span>
      </header>
      {tide.waiting.length === 0 ? (
        <p className="empty">Nothing is waiting. Add a task, or drag one back from the day.</p>
      ) : (
        <ul className="rows">
          {tide.waiting.map((task) => (
            <li key={task.id}>
              <ContextMenu.Root onOpenChange={unlessLifted(api)}>
                <ContextMenu.Trigger
                  render={
                    <div
                      className="row"
                      data-block={task.id}
                      data-lifted={lifted === task.id ? "" : undefined}
                      data-done={task.done ? "" : undefined}
                      {...api.dragProps(task)}
                    />
                  }
                >
                  <Square category={task.category} />
                  <div className="row-text">
                    <p className="row-title">{task.title}</p>
                    <p className="quiet">
                      {CATEGORY_NAME[task.category]}, {length(task.minutes)}
                      {task.done && ", done"}
                    </p>
                  </div>
                  <div className="row-actions">
                    <IconButton
                      label={`Schedule ${task.title}`}
                      data-task={task.id}
                      onClick={() => api.begin(task)}
                    >
                      <IconCalendarPlus size={18} aria-hidden="true" />
                    </IconButton>
                    <Menu.Root>
                      <Menu.Trigger className="icon-button" aria-label={`More for ${task.title}`}>
                        <IconDots size={18} aria-hidden="true" />
                      </Menu.Trigger>
                      <MenuShell>
                        <TaskActions task={task} tide={tide} api={api} editor={editor} />
                      </MenuShell>
                    </Menu.Root>
                  </div>
                </ContextMenu.Trigger>
                <ContextShell>
                  <TaskActions task={task} tide={tide} api={api} editor={editor} />
                </ContextShell>
              </ContextMenu.Root>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Day({
  tide,
  api,
  editor,
  scroller,
  sheet,
  hour,
}: Parts & {
  /** The height of an hour, in pixels. */
  readonly hour: number
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly sheet: RefObject<HTMLDivElement | null>
}) {
  const y = (minute: number) => ((minute - tide.dayStart) / 60) * hour
  const { placing } = api

  const toNow = (behavior: ScrollBehavior) => {
    const element = scroller.current
    element?.scrollTo({ top: y(tide.minute) - element.clientHeight * 0.35, behavior })
  }

  // The day opens at the present moment.
  const opening = useRef(toNow)
  useLayoutEffect(() => {
    opening.current("auto")
  }, [])

  return (
    <section className="column day" aria-labelledby="day-title">
      <header className="column-head">
        <h2 id="day-title">Day</h2>
        <button
          type="button"
          className="button small"
          onClick={() => toNow(prefersReducedMotion() ? "auto" : "smooth")}
        >
          <Sr>Go to </Sr>
          <span className="cap">now</span>
          <span className="mono">{clock(tide.minute)}</span>
        </button>
      </header>
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a region that scrolls takes the keyboard */}
      <section className="scroller" ref={scroller} tabIndex={0} aria-label="Timeline of the day">
        <div
          className="sheet"
          ref={sheet}
          style={{ height: y(DAY_END) }}
          onPointerDown={(event) => {
            if (placing?.by !== "keys") return
            const box = event.currentTarget.getBoundingClientRect()
            api.steer(((event.clientY - box.top) / hour) * 60 + tide.dayStart)
          }}
        >
          <ol className="hours" aria-hidden="true">
            {hoursFrom(tide.dayStart).map((mark) => (
              <li key={mark} style={{ top: y(mark * 60) }}>
                {Math.abs(mark * 60 - tide.minute) * hour > 60 * 16 && (
                  <span className="mono">{clock(mark * 60)}</span>
                )}
              </li>
            ))}
          </ol>
          <div className="track" aria-hidden="true">
            {tide.sessions.map((session) => (
              <span
                key={`${session.taskId}-${session.from}`}
                className="stretch"
                style={{
                  top: y(session.from),
                  height: Math.max(2, y(session.to) - y(session.from)),
                }}
              />
            ))}
          </div>
          <ol className="blocks">
            {tide.scheduled.map((task) => {
              const start = task.start ?? 0
              const running = tide.active?.id === task.id && tide.phase === "running"
              return (
                <li key={task.id}>
                  <ContextMenu.Root onOpenChange={unlessLifted(api)}>
                    <Menu.Root>
                      <ContextMenu.Trigger
                        render={
                          <Menu.Trigger
                            className="block"
                            data-task={task.id}
                            data-block={task.id}
                            data-short={task.minutes <= 30 ? "" : undefined}
                            data-running={running ? "" : undefined}
                            data-done={task.done ? "" : undefined}
                            data-lifted={placing?.task.id === task.id ? "" : undefined}
                            style={{ top: y(start) + 1, height: (task.minutes / 60) * hour - 2 }}
                            {...api.dragProps(task, (event) => {
                              const box = event.currentTarget.getBoundingClientRect()
                              return ((event.clientY - box.top) / hour) * 60
                            })}
                          />
                        }
                      >
                        <span className="block-title">
                          <Square category={task.category} />
                          <span className="name">{task.title}</span>
                          {task.done && <IconCheck size={14} aria-hidden="true" />}
                        </span>
                        <span className="block-meta">
                          <Sr>, </Sr>
                          <span className="mono">
                            {clock(start)}–{clock(start + task.minutes)}
                          </span>
                          <span className="kind-name">{CATEGORY_NAME[task.category]}</span>
                          {task.done && <Sr>, done</Sr>}
                          {running && <Sr>, on the focus timer</Sr>}
                        </span>
                        <span
                          className="band"
                          aria-hidden="true"
                          style={{ transform: `scaleX(${progress(task)})` }}
                        />
                      </ContextMenu.Trigger>
                      <MenuShell>
                        <TaskActions task={task} tide={tide} api={api} editor={editor} />
                      </MenuShell>
                    </Menu.Root>
                    <ContextShell>
                      <TaskActions task={task} tide={tide} api={api} editor={editor} />
                    </ContextShell>
                  </ContextMenu.Root>
                </li>
              )
            })}
          </ol>
          <div className="now" aria-hidden="true" style={{ top: y(tide.minute) }}>
            <span className="mono">{clock(tide.minute)}</span>
          </div>
          {placing && placing.start !== null && (
            <div
              className="slot"
              data-clash={placing.clash ? "" : undefined}
              style={{ top: y(placing.start) + 1, height: (placing.task.minutes / 60) * hour - 2 }}
              {...api.previewProps(true)}
            >
              <span className="mono">{clock(placing.start)}</span>
              <span className="name">
                {placing.clash ? `Taken by ${placing.clash.title}` : placing.task.title}
              </span>
            </div>
          )}
        </div>
      </section>
    </section>
  )
}

function Focus({ tide, editor }: Pick<Parts, "tide" | "editor">) {
  const { focus: task, phase, active } = tide
  const live = task !== null && active?.id === task.id
  const totals = dayTotals(tide.scheduled)
  return (
    <section
      className="column focus"
      aria-labelledby="focus-title"
      data-phase={live ? phase : "idle"}
    >
      <header className="column-head">
        <h2 id="focus-title">Focus</h2>
        <output className="quiet">
          {live
            ? { running: "Running", paused: "Paused", finished: "Time is up", idle: "" }[phase]
            : "Ready"}
        </output>
      </header>
      {task ? (
        <>
          <p className="readout mono" role="timer" aria-label="Time left">
            {countdown(remaining(task))}
          </p>
          <div className="gauge" aria-hidden="true">
            <span style={{ transform: `scaleX(${progress(task)})` }} />
          </div>
          <div className="focus-task">
            <p className="focus-name">
              <Square category={task.category} /> {task.title}
            </p>
            <p className="quiet">
              {task.start === null ? "Not scheduled" : span(task.start, task.minutes)}
            </p>
            <p className="quiet">
              {length(Math.floor(task.focused / 60))} of {length(task.minutes)} focused
            </p>
          </div>
          <div className="controls">
            {live && phase === "running" ? (
              <button type="button" className="button primary" onClick={tide.pause} data-home="">
                <IconPlayerPauseFilled size={16} aria-hidden="true" /> Pause
              </button>
            ) : live && phase === "finished" ? (
              <button
                type="button"
                className="button primary"
                onClick={() => tide.toggleDone(task.id)}
              >
                <IconCheck size={16} aria-hidden="true" /> Mark as done
              </button>
            ) : (
              <button
                type="button"
                className="button primary"
                data-home=""
                onClick={() => tide.start(task.id)}
              >
                <IconPlayerPlayFilled size={16} aria-hidden="true" />
                {live ? "Resume" : "Start focus"}
              </button>
            )}
            {live && phase === "finished" ? (
              <button type="button" className="button" onClick={() => tide.extend(task.id)}>
                <IconPlus size={16} aria-hidden="true" /> 15 min
              </button>
            ) : (
              <button type="button" className="button" disabled={!live} onClick={tide.stop}>
                <IconPlayerStopFilled size={16} aria-hidden="true" /> Stop
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="empty">
          <p>No task to focus on. Add one to begin.</p>
          <button type="button" className="button primary" data-home="" onClick={editor.add}>
            <IconPlus size={16} aria-hidden="true" /> Add task
          </button>
        </div>
      )}
      <dl className="facts">
        <div>
          <dt>Planned</dt>
          <dd>{length(totals.planned)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>{length(totals.focused)}</dd>
        </div>
        <div>
          <dt>Done</dt>
          <dd>
            {totals.done} of {totals.tasks}
          </dd>
        </div>
      </dl>
    </section>
  )
}

function Week({ tide }: { readonly tide: Tide }) {
  const days = pastWeek(tide.date)
  const totals = weekTotals(days)
  const most = Math.max(...days.map((day) => Math.max(day.planned, day.focused)))
  const kinds = focusByCategory(days)
  const top = kinds[0]?.focused ?? 1
  const first = days[0]?.date ?? tide.date
  const last = days.at(-1)?.date ?? tide.date
  return (
    /* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a region that scrolls takes the keyboard */
    <section className="week" tabIndex={0} aria-label="Weekly review">
      <section className="column" aria-labelledby="week-title">
        <header className="column-head">
          <h2 id="week-title">Past week</h2>
          <span className="quiet">
            {dayAndMonthShort(first)} to {dayAndMonthShort(last)}
          </span>
        </header>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className="wide">
                <span className="legend">
                  <i className="key focused" aria-hidden="true" /> Focused
                  <i className="key planned" aria-hidden="true" /> Planned
                </span>
              </th>
              <th scope="col" className="figure">
                Focused
              </th>
              <th scope="col" className="figure">
                Planned
              </th>
              <th scope="col" className="figure">
                Done
              </th>
            </tr>
          </thead>
          <tbody>
            {days.map((day, index) => (
              <tr key={day.date.getTime()}>
                <th scope="row">
                  {weekday(day.date)} <span className="quiet">{day.date.getDate()}</span>
                </th>
                <td className="wide">
                  <Sr>{Math.round((day.focused / day.planned) * 100)}% of the plan</Sr>
                  <div className="bar" aria-hidden="true">
                    <span className="planned" style={{ width: `${(day.planned / most) * 100}%` }} />
                    <span
                      className="focused"
                      style={{
                        width: `${(day.focused / most) * 100}%`,
                        animationDelay: `${index * 30}ms`,
                      }}
                    />
                  </div>
                </td>
                <td className="figure">{length(day.focused)}</td>
                <td className="figure">{length(day.planned)}</td>
                <td className="figure">
                  {day.done} of {day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td className="wide quiet">
                {Math.round((totals.focused / totals.planned) * 100)}% of the plan was focused
              </td>
              <td className="figure">{length(totals.focused)}</td>
              <td className="figure">{length(totals.planned)}</td>
              <td className="figure">
                {totals.done} of {totals.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section className="column" aria-labelledby="kinds-title">
        <header className="column-head">
          <h2 id="kinds-title">Where the focus went</h2>
        </header>
        <ul className="shares">
          {kinds.map(({ category, focused }) => (
            <li key={category}>
              <span className="share-name">
                <Square category={category} /> {CATEGORY_NAME[category]}
              </span>
              <span className="share-figure">{length(focused)}</span>
              <span className="share-bar" aria-hidden="true">
                <span data-kind={category} style={{ width: `${(focused / top) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </section>
    </section>
  )
}

/** The Swiss page: inbox, day and focus in three columns under the date, or the week as a table. */
export function Grid() {
  const tide = useTide()
  const editor = useEditor()
  const root = useRoot()
  const scroller = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)
  const wide = useMedia("(min-width: 760px)")
  const [pane, setPane] = useState<Pane>("day")
  const hour = wide ? HOUR : HOUR_NARROW

  const api = usePlacing(tide, {
    root,
    list,
    scroller: { ref: scroller, axis: "y" },
    landing: { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    onBegin: () => setPane("day"),
    timeAt: (x, y, grab) => {
      const box = scroller.current?.getBoundingClientRect()
      const page = sheet.current?.getBoundingClientRect()
      if (!box || !page) return null
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
      return ((y - page.top) / hour) * 60 - grab + tide.dayStart
    },
  })

  const parts = { tide, api, editor }
  const inbox = <Inbox {...parts} listRef={list} />
  const day = <Day {...parts} hour={hour} scroller={scroller} sheet={sheet} />
  const focus = <Focus tide={tide} editor={editor} />
  const week = <Week tide={tide} />
  const shown = wide && pane !== "week" ? "day" : pane
  const ticking = tide.active && tide.phase !== "idle"

  return (
    <Tabs.Root
      className="page"
      value={shown}
      onValueChange={(value) => setPane(value as Pane)}
      render={<main />}
    >
      <header className="top">
        <h1>
          <span>
            {weekday(tide.date)} {tide.date.getDate()}
          </span>{" "}
          <span className="month">{monthAndYear(tide.date)}</span>
        </h1>
        <div className="top-actions">
          <button type="button" className="button add" onClick={editor.add}>
            <IconPlus size={18} aria-hidden="true" /> Add task
          </button>
        </div>
      </header>
      <Tabs.List className="tabs" aria-label="Parts of the planner">
        {!wide && (
          <Tabs.Tab value="inbox" className="tab">
            <IconInbox size={20} aria-hidden="true" /> Inbox
          </Tabs.Tab>
        )}
        <Tabs.Tab value="day" className="tab">
          <IconTimeline size={20} aria-hidden="true" /> Day
        </Tabs.Tab>
        {!wide && (
          <Tabs.Tab value="focus" className="tab" data-live={ticking ? "" : undefined}>
            <IconPlayerPlayFilled size={20} aria-hidden="true" />
            {tide.active && ticking ? (
              <>
                <Sr>Focus </Sr>
                <span className="mono">{countdown(remaining(tide.active))}</span>
              </>
            ) : (
              "Focus"
            )}
          </Tabs.Tab>
        )}
        <Tabs.Tab value="week" className="tab">
          <IconCalendarWeek size={20} aria-hidden="true" /> Week
        </Tabs.Tab>
      </Tabs.List>
      {wide ? (
        <Tabs.Panel value="day" className="panel columns" keepMounted>
          {inbox}
          {day}
          {focus}
        </Tabs.Panel>
      ) : (
        <>
          <Tabs.Panel value="inbox" className="panel" keepMounted>
            {inbox}
          </Tabs.Panel>
          <Tabs.Panel value="day" className="panel" keepMounted>
            {day}
          </Tabs.Panel>
          <Tabs.Panel value="focus" className="panel">
            {focus}
          </Tabs.Panel>
        </>
      )}
      <Tabs.Panel value="week" className="panel">
        {week}
      </Tabs.Panel>
      <PlacingBar
        api={api}
        earlier={<IconArrowUp size={16} aria-hidden="true" />}
        later={<IconArrowDown size={16} aria-hidden="true" />}
      />
      {api.placing?.by === "pointer" && (
        <div className="ghost" ref={api.ghost} data-dragging="" aria-hidden="true">
          <div className="ghost-row" data-on={api.placing.start === null ? undefined : ""}>
            <Square category={api.placing.task.category} />
            <span className="name">{api.placing.task.title}</span>
            <span className="mono">{length(api.placing.task.minutes)}</span>
          </div>
        </div>
      )}
      <TaskDialog editor={editor} tide={tide} mark={(category) => <Square category={category} />} />
    </Tabs.Root>
  )
}
