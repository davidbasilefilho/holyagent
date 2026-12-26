"use client"

import { Menu } from "@base-ui/react/menu"
import {
  IconCalendarPlus,
  IconCheck,
  IconDots,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import {
  type Category,
  CATEGORY_NAME,
  DAY_END,
  DAY_START,
  type Session,
  type Task,
} from "../../tide/data"
import { TaskEditor, useEditor } from "../../tide/editor"
import { NoticeBar, PlaceBar, SpeedToggle } from "../../tide/parts"
import { readTask } from "../../tide/phrase"
import {
  focusMovedOn,
  focusTask,
  type Placement,
  type Placing,
  PlaceSlider,
  placementText,
  prefersStill,
  usePlacing,
} from "../../tide/placing"
import { remaining, type Scheduled, share, type Tide, useTide } from "../../tide/store"
import {
  bestDay,
  clock,
  countdown,
  dateParts,
  focusByCategory,
  HOURS,
  lastWeek,
  length,
  useToday,
  weekTotals,
} from "../../tide/time"

import styles from "./grid.module.css"

type Panel = "inbox" | "day" | "focus" | "week"

const RANGE = DAY_END - DAY_START

/** A place on the day's axis, as shares of its height. */
const place = (start: number, duration: number): CSSProperties => ({
  top: `${((start - DAY_START) / RANGE) * 100}%`,
  height: `${(duration / RANGE) * 100}%`,
})

const taskMenu = Menu.createHandle<string>()

function Square({ category }: { readonly category: Category }) {
  return <span className={styles.square} data-category={category} aria-hidden="true" />
}

/** Vision 1, Grid: three open columns under a large date, and one signal blue. */
export function Grid({ builtOn }: { readonly builtOn: string }) {
  const tide = useTide("inbox")
  const editor = useEditor()
  const today = useToday(builtOn)
  const [panel, setPanel] = useState<Panel>("day")
  const inbox = useRef<HTMLElement>(null)
  const inboxTab = useRef<HTMLButtonElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)

  const within = (element: HTMLElement | null, x: number, y: number) => {
    const box = element?.getBoundingClientRect()
    return (
      box !== undefined &&
      box.width > 0 &&
      x >= box.left &&
      x <= box.right &&
      y >= box.top &&
      y <= box.bottom
    )
  }

  const placing = usePlacing({
    tide,
    minuteAt: (x, y) => {
      const box = track.current?.getBoundingClientRect()
      if (box === undefined || !within(scroller.current, x, y)) return null
      return DAY_START + ((y - box.top) / box.height) * RANGE
    },
    overTray: (x, y) => within(inbox.current, x, y) || within(inboxTab.current, x, y),
    scrollers: () => [scroller.current],
    onBegin: () => setPanel("day"),
    settle: { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" },
  })

  const jump = (smooth: boolean) => {
    const area = scroller.current
    if (area === null || track.current === null) return
    const y = ((tide.now - DAY_START) / RANGE) * track.current.offsetHeight
    area.scrollTo({
      top: y - area.clientHeight * 0.3,
      behavior: smooth && !prefersStill() ? "smooth" : "auto",
    })
  }
  useEffect(() => {
    jump(false)
    // oxlint-disable-next-line react/exhaustive-deps -- only as the page opens
  }, [])

  const week = panel === "week"
  const date = dateParts(today)
  const { focus } = tide

  return (
    <main className={`${styles.theme} ${styles.root}`} data-panel={panel}>
      <header className={styles.header}>
        <h1>
          {date.weekday} {date.day}
          <span>
            {date.month} {date.year}
          </span>
        </h1>
        <div className={styles.tools}>
          <div className={styles.switch}>
            <button type="button" aria-pressed={!week} onClick={() => setPanel("day")}>
              Day
            </button>
            <button type="button" aria-pressed={week} onClick={() => setPanel("week")}>
              Week
            </button>
          </div>
          <SpeedToggle tide={tide} className={styles.speed} />
        </div>
      </header>

      <div className={styles.columns} hidden={week}>
        <section
          ref={inbox}
          className={styles.inbox}
          aria-labelledby="inbox-title"
          data-over={placing.placement?.overTray === true ? "" : undefined}
        >
          <div className={styles.head}>
            <h2 id="inbox-title">Inbox</h2>
            <span>{tide.waiting.length}</span>
            <button type="button" className={styles.link} onClick={editor.add}>
              <IconPlus aria-hidden="true" size={16} /> Add task
            </button>
          </div>
          <QuickAdd tide={tide} />
          <ul className={styles.list}>
            {tide.waiting.map((task) => (
              <InboxRow key={task.id} task={task} tide={tide} placing={placing} />
            ))}
          </ul>
          {tide.waiting.length === 0 ? (
            <p className={styles.empty}>
              Nothing is waiting. Type a task above, or drag one back from the day.
            </p>
          ) : null}
        </section>

        <section className={styles.day} aria-labelledby="day-title">
          <div className={styles.head}>
            <h2 id="day-title">Day</h2>
            <span>{length(tide.totals.planned)} planned</span>
            <button type="button" className={styles.link} onClick={() => jump(true)}>
              Now {clock(tide.now)}
            </button>
          </div>
          <PlaceBar placing={placing} className={styles.placeBar} />
          <div ref={scroller} className={styles.scroller}>
            <div ref={track} className={styles.track}>
              <Hours now={tide.now} />
              <Sessions sessions={tide.sessions} running={tide.running} />
              <ol className={styles.blocks} aria-label="Scheduled tasks">
                {tide.scheduled.map((task) => (
                  <Block key={task.id} task={task} tide={tide} placing={placing} />
                ))}
              </ol>
              <Preview placing={placing} />
              <div
                className={styles.now}
                data-running={tide.running ? "" : undefined}
                style={place(tide.now, 0)}
                aria-hidden="true"
              >
                <span>{clock(tide.now)}</span>
              </div>
            </div>
          </div>
        </section>

        <FocusPanel tide={tide} />
      </div>

      {week ? <Week today={today} /> : null}

      <nav className={styles.tabs} aria-label="Views">
        {(["inbox", "day", "focus", "week"] as const).map((name) => (
          <button
            key={name}
            ref={name === "inbox" ? inboxTab : undefined}
            type="button"
            aria-current={panel === name ? "page" : undefined}
            onClick={() => setPanel(name)}
          >
            {name === "focus" && tide.active !== null ? (
              <>
                Focus <span>{countdown(remaining(tide.active))}</span>
              </>
            ) : (
              { inbox: "Inbox", day: "Day", focus: "Focus", week: "Week" }[name]
            )}
          </button>
        ))}
      </nav>

      {placing.dragging && placing.placement !== null ? (
        <div ref={placing.ghostRef} className={styles.ghost} aria-hidden="true">
          <Square category={placing.placement.task.category} />
          {placing.placement.task.title}
        </div>
      ) : null}
      <TaskMenu tide={tide} placing={placing} onEdit={editor.edit} />
      <TaskEditor
        tide={tide}
        editor={editor}
        className={`${styles.theme} ${styles.dialog}`}
        backdropClassName={styles.backdrop}
        mark={Square}
      />
      <NoticeBar tide={tide} className={styles.notice} />
      <p className="tide-hidden" aria-live="polite">
        {focus !== null && tide.timer.status === "finished" ? "The timer has finished" : ""}
      </p>
    </main>
  )
}

function QuickAdd({ tide }: { readonly tide: Tide }) {
  const [text, setText] = useState("")
  return (
    <form
      className={styles.quick}
      onSubmit={(event) => {
        event.preventDefault()
        const draft = readTask(text)
        if (draft.title === "")
          return tide.say("Type a name first, for example Call mum 45m", "error")
        tide.add(draft)
        setText("")
      }}
    >
      <input
        aria-label="New task, with an optional length such as 45m"
        placeholder="New task 45m, then Enter"
        value={text}
        autoComplete="off"
        onChange={(event) => setText(event.target.value)}
      />
    </form>
  )
}

interface RowProps {
  readonly task: Task
  readonly tide: Tide
  readonly placing: Placing
}

function DoneBox({ task, tide }: Pick<RowProps, "task" | "tide">) {
  return (
    <button
      type="button"
      data-no-drag=""
      className={styles.check}
      aria-pressed={task.done}
      aria-label={`Done: ${task.title}`}
      onClick={() => tide.toggleDone(task.id)}
    >
      <IconCheck aria-hidden="true" size={14} stroke={2.5} />
    </button>
  )
}

function More({ task }: { readonly task: Task }) {
  return (
    <Menu.Trigger
      handle={taskMenu}
      payload={task.id}
      id={`menu-${task.id}`}
      data-no-drag=""
      className={styles.more}
      aria-label={`Actions for ${task.title}`}
    >
      <IconDots aria-hidden="true" size={18} />
    </Menu.Trigger>
  )
}

/** The secondary button of a mouse opens the same menu as the dots. */
const openMenu = (task: Task) => (event: { preventDefault: () => void }) => {
  event.preventDefault()
  taskMenu.open(`menu-${task.id}`)
}

function InboxRow({ task, tide, placing }: RowProps) {
  return (
    <li
      className={styles.row}
      data-block={task.id}
      data-drag-box=""
      data-lifted={placing.placement?.taskId === task.id ? "" : undefined}
      data-selected={tide.selectedId === task.id ? "" : undefined}
    >
      <DoneBox task={task} tide={tide} />
      <button
        type="button"
        id={`task-${task.id}`}
        className={styles.name}
        aria-pressed={tide.selectedId === task.id}
        onClick={() => tide.select(task.id)}
        onContextMenu={openMenu(task)}
        {...placing.handle(task)}
      >
        <strong>{task.title}</strong>
        <span className={styles.meta}>
          <Square category={task.category} />
          {CATEGORY_NAME[task.category]}
          <time>{length(task.duration)}</time>
        </span>
      </button>
      <button
        type="button"
        data-no-drag=""
        className={styles.more}
        aria-label={`Schedule ${task.title}`}
        title="Schedule with the keyboard or by pressing the day"
        onClick={() => placing.begin(task)}
      >
        <IconCalendarPlus aria-hidden="true" size={18} />
      </button>
      <More task={task} />
    </li>
  )
}

function Hours({ now }: { readonly now: number }) {
  return (
    <div className={styles.hours} aria-hidden="true">
      {HOURS.map((hour) => (
        <div key={hour} style={place(hour * 60, 60)}>
          <span data-hidden={Math.abs(hour * 60 - now) < 14 ? "" : undefined}>
            {clock(hour * 60)}
          </span>
        </div>
      ))}
    </div>
  )
}

/** Where the day was spent in focus: a line along the hours that grows while the timer runs. */
function Sessions({
  sessions,
  running,
}: {
  readonly sessions: ReadonlyArray<Session>
  readonly running: boolean
}) {
  return (
    <div className={styles.sessions} aria-hidden="true">
      {sessions.map((session, index) => (
        <i
          key={session.id}
          data-live={running && index === sessions.length - 1 ? "" : undefined}
          style={place(session.start, session.end - session.start)}
        />
      ))}
    </div>
  )
}

function Block({ task, tide, placing }: RowProps & { readonly task: Scheduled }) {
  const live = tide.active?.id === task.id
  return (
    <li
      className={styles.block}
      style={place(task.start, task.duration)}
      data-block={task.id}
      data-drag-box=""
      data-size={task.duration < 30 ? "small" : task.duration < 45 ? "medium" : "large"}
      data-done={task.done ? "" : undefined}
      data-live={live ? "" : undefined}
      data-lifted={placing.placement?.taskId === task.id ? "" : undefined}
      data-selected={tide.selectedId === task.id ? "" : undefined}
    >
      <i className={styles.band} style={{ scale: `1 ${share(task)}` }} aria-hidden="true" />
      <DoneBox task={task} tide={tide} />
      <button
        type="button"
        id={`task-${task.id}`}
        className={styles.name}
        aria-pressed={tide.selectedId === task.id}
        onClick={() => tide.select(task.id)}
        onContextMenu={openMenu(task)}
        {...placing.handle(task)}
      >
        <strong>{task.title}</strong>
        <span className={styles.meta}>
          <Square category={task.category} />
          <b>{CATEGORY_NAME[task.category]}</b>
          <time>
            {clock(task.start)}–{clock(task.start + task.duration)}
          </time>
        </span>
      </button>
      <More task={task} />
    </li>
  )
}

function Preview({ placing }: { readonly placing: Placing }) {
  const { placement } = placing
  if (placement === null || placement.start === null) return null
  const style = place(placement.start, placement.task.duration)
  const text = <PreviewText placement={placement} />
  return placement.mode === "keys" ? (
    <PlaceSlider placing={placing} placement={placement} className={styles.preview} style={style}>
      {text}
    </PlaceSlider>
  ) : (
    <div
      className={styles.preview}
      style={style}
      data-conflict={placement.conflict === undefined ? undefined : ""}
      aria-hidden="true"
    >
      {text}
    </div>
  )
}

function PreviewText({ placement }: { readonly placement: Placement }) {
  return <span>{placementText(placement)}</span>
}

function TaskMenu({
  tide,
  placing,
  onEdit,
}: {
  readonly tide: Tide
  readonly placing: Placing
  readonly onEdit: (task: Task) => void
}) {
  // Moving and removing send the keyboard elsewhere, so the closing menu must not take it back.
  const leaves = useRef(false)
  return (
    <Menu.Root handle={taskMenu} modal={false}>
      {({ payload }) => {
        const task = tide.tasks.find((candidate) => candidate.id === payload)
        const live = tide.timer.status === "running" && tide.active?.id === task?.id
        return (
          <Menu.Portal>
            <Menu.Positioner sideOffset={4} align="end" className={styles.positioner}>
              <Menu.Popup
                className={`${styles.theme} ${styles.menu}`}
                data-popup=""
                finalFocus={() => {
                  const stay = !leaves.current && !focusMovedOn()
                  leaves.current = false
                  return stay
                }}
              >
                {task === undefined ? null : (
                  <>
                    {live ? (
                      <Menu.Item onClick={tide.pause}>Pause focus</Menu.Item>
                    ) : (
                      <Menu.Item disabled={task.done} onClick={() => tide.start(task.id)}>
                        Start focus
                      </Menu.Item>
                    )}
                    <Menu.Item onClick={() => tide.toggleDone(task.id)}>
                      {task.done ? "Reopen" : "Mark as done"}
                    </Menu.Item>
                    <Menu.Item
                      disabled={task.done}
                      onClick={() => {
                        leaves.current = true
                        placing.begin(task)
                      }}
                    >
                      {task.start === null ? "Schedule" : "Move"}
                    </Menu.Item>
                    {task.start === null ? null : (
                      <Menu.Item
                        onClick={() => {
                          leaves.current = true
                          tide.unplace(task.id)
                          focusTask(task.id)
                        }}
                      >
                        Back to inbox
                      </Menu.Item>
                    )}
                    <Menu.Item onClick={() => onEdit(task)}>Edit</Menu.Item>
                    <Menu.Separator className={styles.rule} />
                    <Menu.Item
                      onClick={() => {
                        leaves.current = true
                        tide.remove(task.id)
                      }}
                    >
                      Remove
                    </Menu.Item>
                  </>
                )}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        )
      }}
    </Menu.Root>
  )
}

const STATUS = {
  idle: "Ready to start",
  running: "In focus",
  paused: "Paused",
  finished: "Time is up",
} as const

function FocusPanel({ tide }: { readonly tide: Tide }) {
  const { focus: task, timer, totals } = tide
  return (
    <section className={styles.focus} aria-labelledby="focus-title" data-status={timer.status}>
      <div className={styles.head}>
        <h2 id="focus-title">Focus</h2>
        <span className={styles.status}>
          {task === null ? "" : task.done ? "Done" : STATUS[timer.status]}
        </span>
      </div>
      {task === null ? (
        <p className={styles.empty}>Select a task in the inbox or on the day to focus on it.</p>
      ) : (
        <>
          <p
            className={styles.timer}
            role="timer"
            aria-label={`${countdown(remaining(task))} left`}
          >
            {countdown(remaining(task))}
          </p>
          <div className={styles.progress} aria-hidden="true">
            <i style={{ scale: `${share(task)} 1` }} />
          </div>
          <h3>{task.title}</h3>
          <p className={styles.meta}>
            <Square category={task.category} />
            {CATEGORY_NAME[task.category]}
            <time>
              {task.start === null
                ? "Not scheduled"
                : `${clock(task.start)}–${clock(task.start + task.duration)}`}
            </time>
          </p>
          <div className={styles.controls}>
            {timer.status === "running" ? (
              <button type="button" className={styles.secondary} onClick={tide.pause}>
                <IconPlayerPause aria-hidden="true" size={20} /> Pause
              </button>
            ) : timer.status === "finished" ? (
              <button
                type="button"
                className={styles.primary}
                onClick={() => tide.toggleDone(task.id)}
              >
                <IconCheck aria-hidden="true" size={20} /> Mark as done
              </button>
            ) : (
              <button
                type="button"
                className={styles.primary}
                disabled={task.done || remaining(task) === 0}
                onClick={() => tide.start(task.id)}
              >
                <IconPlayerPlay aria-hidden="true" size={20} />
                {timer.status === "paused" ? "Resume" : "Start focus"}
              </button>
            )}
            <button
              type="button"
              className={styles.secondary}
              disabled={tide.active === null}
              onClick={tide.stop}
            >
              <IconPlayerStop aria-hidden="true" size={20} /> Stop
            </button>
          </div>
          <div className={styles.links}>
            <button type="button" className={styles.link} onClick={() => tide.extend(task.id)}>
              Add 15 min
            </button>
            {timer.status === "finished" ? null : (
              <button
                type="button"
                className={styles.link}
                onClick={() => tide.toggleDone(task.id)}
              >
                {task.done ? "Reopen task" : "Mark as done"}
              </button>
            )}
          </div>
        </>
      )}
      <dl className={styles.figures}>
        {task === null || task.done ? null : (
          <div>
            <dt>{tide.running ? "Ends at" : "Would end at"}</dt>
            <dd>{clock(tide.now + remaining(task))}</dd>
          </div>
        )}
        <div>
          <dt>Planned today</dt>
          <dd>{length(totals.planned)}</dd>
        </div>
        <div>
          <dt>Focused today</dt>
          <dd>{length(Math.floor(totals.focused))}</dd>
        </div>
        <div>
          <dt>Tasks done</dt>
          <dd>
            {totals.done} of {totals.count}
          </dd>
        </div>
      </dl>
    </section>
  )
}

function Week({ today }: { readonly today: string }) {
  const days = lastWeek(today)
  const totals = weekTotals(days)
  const longest = Math.max(...days.map((day) => day.planned))
  const categories = focusByCategory(days)
  const most = categories[0]?.focused ?? 1
  const best = bestDay(days)
  return (
    <div className={styles.week}>
      <section aria-labelledby="week-title">
        <div className={styles.head}>
          <h2 id="week-title">Last week</h2>
          <span>
            {days[0]?.date} to {days[6]?.date}
          </span>
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Focused</th>
              <th scope="col">Planned</th>
              <th scope="col">Done</th>
              <th scope="col">Focused of planned</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day, index) => (
              <tr key={day.iso}>
                <th scope="row">
                  {day.weekday} <span>{day.date}</span>
                </th>
                <td>{length(day.focused)}</td>
                <td>{length(day.planned)}</td>
                <td>
                  {day.done} of {day.tasks.length}
                </td>
                <td>
                  <div
                    className={styles.bar}
                    style={{ "--order": index, width: `${(day.planned / longest) * 100}%` }}
                  >
                    <i style={{ width: `${(day.focused / day.planned) * 100}%` }} />
                  </div>
                  <span className="tide-hidden">
                    {Math.round((day.focused / day.planned) * 100)}%
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{length(totals.focused)}</td>
              <td>{length(totals.planned)}</td>
              <td>
                {totals.done} of {totals.tasks}
              </td>
              <td>
                {Math.round((totals.focused / totals.planned) * 100)}% of the plan
                {best === undefined ? "" : `, most on ${best.weekday}`}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="where-title">
        <div className={styles.head}>
          <h2 id="where-title">Where the focus went</h2>
        </div>
        <ul className={styles.where}>
          {categories.map(({ category, focused }, index) => (
            <li key={category}>
              <Square category={category} />
              <span>{CATEGORY_NAME[category]}</span>
              <span>{length(focused)}</span>
              <i style={{ "--order": index, width: `${(focused / most) * 100}%` }} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
