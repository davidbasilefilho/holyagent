"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Menu } from "@base-ui/react/menu"
import { Switch } from "@base-ui/react/switch"
import {
  IconArrowBackUp,
  IconArrowsVertical,
  IconCalendarPlus,
  IconCheck,
  IconDots,
  IconGripVertical,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react"

import { cx, Group } from "../../tide/bits"
import {
  CATEGORIES,
  type CategoryId,
  DAY_END,
  DAY_START,
  datePartsOf,
  lastWeek,
  type Task,
  weekTotals,
} from "../../tide/data"
import { type Editor, TaskEditor, useEditor } from "../../tide/editor"
import {
  agendaOf,
  clockOf,
  dayTotals,
  leftOf,
  lengthOf,
  type Scheduled,
  shareOf,
  spanOf,
  timeOf,
  timerOf,
} from "../../tide/time"
import { useDrag } from "../../tide/use-drag"
import {
  afterPopup,
  placingSlider,
  prefersStill,
  type Tide,
  useTide,
  useToday,
} from "../../tide/use-tide"

import s from "./grid.module.css"

type View = "inbox" | "day" | "focus" | "week"

const HOUR = 72
const PAD = 12
const yOf = (minutes: number) => PAD + ((minutes - DAY_START) / 60) * HOUR
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => 6 + index)

const mark = (category: CategoryId) => (
  <span className={s.square} data-category={category} aria-hidden="true" />
)

/** Hours and minutes as a table shows them, `4:35`. */
const hoursOf = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(Math.round(minutes) % 60).padStart(2, "0")}`

function InboxRow({
  task,
  tide,
  editor,
  grab,
  held,
  container,
  onSchedule,
  onFocus,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly editor: Editor
  readonly grab: ReturnType<typeof useDrag>["grab"]
  readonly held: boolean
  readonly container: RefObject<HTMLElement | null>
  readonly onSchedule: (id: string) => void
  readonly onFocus: (id: string) => void
}) {
  return (
    <li className={cx(s.row, held && s.rowHeld, task.done && s.rowDone)} {...grab(task)}>
      <span className={s.grip} data-grip="" aria-hidden="true">
        <IconGripVertical size={16} />
      </span>
      <Checkbox.Root
        className={s.check}
        checked={task.done}
        onCheckedChange={(done) => tide.complete(task.id, done)}
        aria-label={`Done: ${task.title}`}
        data-no-drag=""
      >
        <Checkbox.Indicator className={s.tick}>
          <IconCheck size={14} stroke={2.5} aria-hidden="true" />
        </Checkbox.Indicator>
      </Checkbox.Root>
      <div className={s.rowText}>
        <span className={s.rowTitle}>{task.title}</span>
        <span className={s.meta}>
          {mark(task.category)}
          {CATEGORIES[task.category]}, {lengthOf(task.minutes)}
        </span>
      </div>
      <button
        type="button"
        className={s.iconButton}
        data-task={task.id}
        data-no-drag=""
        aria-label={`Schedule ${task.title}`}
        title="Schedule"
        onClick={() => onSchedule(task.id)}
      >
        <IconCalendarPlus size={18} stroke={1.5} aria-hidden="true" />
      </button>
      <Menu.Root>
        <Menu.Trigger
          className={s.iconButton}
          data-no-drag=""
          aria-label={`More for ${task.title}`}
          title="More"
        >
          <IconDots size={18} stroke={1.5} aria-hidden="true" />
        </Menu.Trigger>
        <Menu.Portal container={container}>
          <Menu.Positioner className={s.popupLayer} align="end" sideOffset={4}>
            <Menu.Popup className={s.menu} finalFocus={afterPopup}>
              <Menu.Item className={s.menuItem} onClick={() => onFocus(task.id)}>
                <IconPlayerPlayFilled size={14} aria-hidden="true" /> Start focus
              </Menu.Item>
              <Menu.Item className={s.menuItem} onClick={() => editor.show(task)}>
                <IconPencil size={14} aria-hidden="true" /> Edit
              </Menu.Item>
              <Menu.Item className={s.menuItem} onClick={() => tide.remove(task.id)}>
                <IconTrash size={14} aria-hidden="true" /> Remove
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </li>
  )
}

function Block({
  task,
  selected,
  running,
  held,
  grab,
  onSelect,
}: {
  readonly task: Scheduled
  readonly selected: boolean
  readonly running: boolean
  readonly held: boolean
  readonly grab: ReturnType<typeof useDrag>["grab"]
  readonly onSelect: (id: string) => void
}) {
  return (
    <li
      className={s.blockPlace}
      style={{ top: yOf(task.start), height: (task.minutes / 60) * HOUR }}
    >
      <button
        type="button"
        className={cx(
          s.block,
          task.minutes < 30 && s.blockShort,
          selected && s.blockSelected,
          running && s.blockRunning,
          task.done && s.blockDone,
          held && s.blockHeld,
        )}
        data-task={task.id}
        aria-pressed={selected}
        onClick={() => onSelect(task.id)}
        {...grab(task)}
      >
        <span className={s.band} aria-hidden="true">
          <span
            className={s.bandFill}
            style={{ transform: `scaleY(${task.done ? 1 : shareOf(task)})` }}
          />
        </span>
        <span className={s.blockLine}>
          {mark(task.category)}
          <span className={s.blockTitle}>{task.title}</span>
          {task.done && <IconCheck size={14} stroke={2.5} aria-label="done" />}
          <span className={s.blockTime}>
            {timeOf(task.start)}–{timeOf(task.start + task.minutes)}
          </span>
        </span>
        {task.minutes >= 45 && (
          <span className={s.blockMore}>
            {CATEGORIES[task.category]}
            {task.focused > 0 && `, ${lengthOf(Math.floor(task.focused / 60))} focused`}
          </span>
        )}
      </button>
    </li>
  )
}

function TaskActions({
  task,
  tide,
  editor,
  onMove,
  onFocus,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly editor: Editor
  readonly onMove: (id: string) => void
  /** Starts the timer from the timeline of a phone, where the focus panel is another tab. */
  readonly onFocus?: () => void
}) {
  return (
    <Group className={s.actions} label={`Change ${task.title}`}>
      {onFocus !== undefined && (
        <button type="button" onClick={onFocus}>
          <IconPlayerPlayFilled size={16} aria-hidden="true" /> Focus
        </button>
      )}
      <button type="button" onClick={() => tide.complete(task.id, !task.done)}>
        <IconCheck size={16} stroke={1.5} aria-hidden="true" />
        {task.done ? "Reopen" : "Mark done"}
      </button>
      <button type="button" onClick={() => editor.show(task)}>
        <IconPencil size={16} stroke={1.5} aria-hidden="true" /> Edit
      </button>
      <button type="button" onClick={() => onMove(task.id)}>
        <IconArrowsVertical size={16} stroke={1.5} aria-hidden="true" />
        {task.start === null ? "Schedule" : "Move"}
      </button>
      {task.start !== null && (
        <button type="button" onClick={() => tide.shelve(task.id)}>
          <IconArrowBackUp size={16} stroke={1.5} aria-hidden="true" /> To inbox
        </button>
      )}
      <button type="button" onClick={() => tide.remove(task.id)}>
        <IconTrash size={16} stroke={1.5} aria-hidden="true" /> Remove
      </button>
    </Group>
  )
}

function FocusPanel({
  task,
  tide,
  editor,
  onMove,
}: {
  readonly task: Task | undefined
  readonly tide: Tide
  readonly editor: Editor
  readonly onMove: (id: string) => void
}) {
  if (task === undefined)
    return <p className={s.empty}>Choose a task on the timeline to focus on it.</p>
  const active = tide.session?.id === task.id
  const running = active && tide.session?.running === true
  const left = leftOf(task)
  return (
    <div className={s.focusBody}>
      <h3 className={s.focusTitle}>{task.title}</h3>
      <p className={s.meta}>
        {mark(task.category)}
        {CATEGORIES[task.category]}
        <span className={s.mono}>
          {task.start === null ? lengthOf(task.minutes) : spanOf(task.start, task.minutes)}
        </span>
      </p>
      <div className={s.timer} role="timer" aria-label="Time left">
        {timerOf(left)}
      </div>
      <div className={s.track} data-active={active}>
        <span style={{ transform: `scaleX(${shareOf(task)})` }} />
      </div>
      <p className={s.timerNote}>
        <span>{lengthOf(Math.floor(task.focused / 60))} focused</span>
        <span>{lengthOf(task.minutes)} planned</span>
      </p>
      <div className={s.controls}>
        {left === 0 ? (
          <>
            {!task.done && (
              <button
                type="button"
                className={s.primary}
                onClick={() => tide.complete(task.id, true)}
              >
                <IconCheck size={18} aria-hidden="true" /> Mark done
              </button>
            )}
            <button type="button" className={s.secondary} onClick={() => tide.extend(task.id)}>
              <IconPlus size={16} aria-hidden="true" /> Add 15 min
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={s.primary}
              onClick={() => (running ? tide.pause() : tide.start(task.id))}
            >
              {running ? (
                <IconPlayerPauseFilled size={16} aria-hidden="true" />
              ) : (
                <IconPlayerPlayFilled size={16} aria-hidden="true" />
              )}
              {running ? "Pause" : active ? "Resume" : "Start focus"}
            </button>
            <button type="button" className={s.secondary} disabled={!active} onClick={tide.stop}>
              <IconPlayerStopFilled size={16} aria-hidden="true" /> Stop
            </button>
          </>
        )}
      </div>
      <TaskActions task={task} tide={tide} editor={editor} onMove={onMove} />
    </div>
  )
}

function Week({ today }: { readonly today: string }) {
  const days = lastWeek(today)
  const totals = weekTotals(days)
  const longest = Math.max(...days.map(({ planned }) => planned))
  const most = totals.categories[0]?.focused ?? 1
  return (
    <div className={s.week}>
      <section className={s.weekTable} aria-labelledby="week-title">
        <header className={s.columnHead}>
          <h2 id="week-title">Last week</h2>
          <p className={s.key}>
            <span className={s.keyFocused} /> Focused <span className={s.keyPlanned} /> Planned
          </p>
        </header>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
              <th scope="col">Focused of planned</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day, index) => (
              <tr key={day.date.weekday}>
                <th scope="row">
                  <span className={s.wide}>{day.date.weekday}</span>
                  <span className={s.narrow}>{day.date.weekday.slice(0, 3)}</span>
                  <span className={s.dayNumber}>{day.date.day}</span>
                </th>
                <td>{hoursOf(day.planned)}</td>
                <td className={s.strong}>{hoursOf(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
                <td>
                  <span className={s.share}>
                    {Math.round((day.focused / day.planned) * 100)}%
                    <span className={s.barPlace}>
                      <span
                        className={s.bar}
                        style={{
                          width: `${(day.planned / longest) * 100}%`,
                          animationDelay: `${index * 25}ms`,
                        }}
                      >
                        <span style={{ width: `${(day.focused / day.planned) * 100}%` }} />
                      </span>
                    </span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{hoursOf(totals.planned)}</td>
              <td className={s.strong}>{hoursOf(totals.focused)}</td>
              <td>
                {totals.done}/{totals.tasks}
              </td>
              <td>
                {Math.round((totals.focused / totals.planned) * 100)}% of the plan
                <span className={s.wide}>, most on {totals.best?.date.weekday}</span>
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="where-title">
        <header className={s.columnHead}>
          <h2 id="where-title">Where the focus went</h2>
        </header>
        <ul className={s.where}>
          {totals.categories.map(({ id, focused }) => (
            <li key={id}>
              {mark(id)}
              <span>{CATEGORIES[id]}</span>
              <span className={s.mono}>{hoursOf(focused)}</span>
              <span className={s.whereBar} aria-hidden="true">
                <span data-category={id} style={{ width: `${(focused / most) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

export function Grid({ builtOn }: { readonly builtOn: string }) {
  const tide = useTide({ pool: "the inbox" })
  const today = useToday(builtOn)
  const date = datePartsOf(today)
  const editor = useEditor()
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>("day")
  const [selectedId, setSelectedId] = useState("t4")

  const { tasks, placing, placingTask, sessionTask, notice } = tide
  const agenda = agendaOf(tasks)
  const inbox = tasks.filter(({ start }) => start === null)
  const nowMinutes = tide.now / 60
  const selected = tasks.find(({ id }) => id === selectedId)
  const current = agenda.find(
    ({ start, minutes }) => start <= nowMinutes && nowMinutes < start + minutes,
  )
  const focusTask = selected ?? sessionTask ?? current
  const totals = dayTotals(tasks)

  const drag = useDrag({
    tide,
    scroller,
    settle: { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    locate: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const page = sheet.current?.getBoundingClientRect()
      if (box === undefined || page === undefined || box.width === 0) return null
      if (x < box.left - 24 || x > box.right + 24 || y < box.top - 24 || y > box.bottom + 24)
        return null
      return DAY_START + ((y - page.top - PAD) / HOUR) * 60
    },
    onPickUp: () => setView("day"),
    onDrop: (task) => setSelectedId(task.id),
  })

  const jumpTo = (minutes: number, smooth: boolean) =>
    scroller.current?.scrollTo({
      top: yOf(minutes) - 140,
      behavior: smooth && !prefersStill() ? "smooth" : "instant",
    })

  // The page opens on the present moment.
  useLayoutEffect(() => {
    scroller.current?.scrollTo({ top: yOf(10 * 60 + 24) - 190, behavior: "instant" })
  }, [])

  const byKeys = placing?.by === "keys"
  const placingStart = placing?.start ?? null
  useEffect(() => {
    if (byKeys) ghost.current?.focus({ preventScroll: true })
  }, [byKeys])
  useEffect(() => {
    if (!byKeys || placingStart === null) return
    scroller.current?.scrollTo({ top: yOf(placingStart) - 180, behavior: "instant" })
  }, [byKeys, placingStart])

  const place = (id: string) => {
    setView("day")
    setSelectedId(id)
    tide.pickUp(id, "keys")
  }

  /** Starts the timer on a task and shows it: on a phone the focus panel is a tab of its own. */
  const focus = (id: string) => {
    setSelectedId(id)
    tide.start(id)
    setView("focus")
  }

  const tabs: ReadonlyArray<{ readonly id: View; readonly label: string }> = [
    { id: "inbox", label: "Inbox" },
    { id: "day", label: "Day" },
    { id: "focus", label: "Focus" },
    { id: "week", label: "Week" },
  ]

  return (
    <div ref={root} className={s.root}>
      <main className={s.page} data-view={view} data-dragging={drag.held !== null}>
        <header className={s.head}>
          <div className={s.date}>
            <h1>
              {date.weekday} {date.day}
            </h1>
            <p>
              {date.month} {date.year}
            </p>
          </div>
          <dl className={s.totals}>
            <div>
              <dt>Planned</dt>
              <dd>{lengthOf(totals.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{lengthOf(Math.floor(totals.focused))}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {totals.done} of {totals.tasks}
              </dd>
            </div>
          </dl>
          <nav className={s.switch} aria-label="Day or week">
            <button
              type="button"
              aria-current={view === "week" ? undefined : "page"}
              onClick={() => setView("day")}
            >
              Day
            </button>
            <button
              type="button"
              aria-current={view === "week" ? "page" : undefined}
              onClick={() => setView("week")}
            >
              Week
            </button>
          </nav>
        </header>

        {view === "week" ? (
          <Week today={today} />
        ) : (
          <div className={s.columns}>
            <section className={s.inbox} aria-labelledby="inbox-title" data-pool="">
              <header className={s.columnHead}>
                <h2 id="inbox-title">
                  Inbox <span className={s.count}>{inbox.length}</span>
                </h2>
                <button type="button" className={s.textButton} onClick={() => editor.show()}>
                  <IconPlus size={16} stroke={1.5} aria-hidden="true" /> Add task
                </button>
              </header>
              {inbox.length === 0 ? (
                <p className={s.empty}>Every task has a time. Drag one here to unschedule it.</p>
              ) : (
                <ul className={s.rows}>
                  {inbox.map((task) => (
                    <InboxRow
                      key={task.id}
                      task={task}
                      tide={tide}
                      editor={editor}
                      grab={drag.grab}
                      held={drag.held?.id === task.id}
                      container={root}
                      onSchedule={place}
                      onFocus={focus}
                    />
                  ))}
                </ul>
              )}
            </section>

            <section className={s.day} aria-labelledby="day-title">
              <header className={s.columnHead}>
                <h2 id="day-title">Timeline</h2>
                {byKeys ? (
                  <Group className={s.placing} label="Move the task">
                    <button type="button" onClick={() => tide.nudge(-15)}>
                      Earlier
                    </button>
                    <button type="button" onClick={() => tide.nudge(15)}>
                      Later
                    </button>
                    <button type="button" onClick={tide.letGo}>
                      Cancel
                    </button>
                    <button type="button" className={s.placeNow} onClick={tide.land}>
                      Put here
                    </button>
                  </Group>
                ) : (
                  <button
                    type="button"
                    className={s.textButton}
                    onClick={() => jumpTo(nowMinutes, true)}
                  >
                    Go to now
                  </button>
                )}
              </header>
              <div className={s.scroller} ref={scroller}>
                <div className={s.sheet} ref={sheet} style={{ height: yOf(DAY_END) + PAD }}>
                  {HOURS.map((hour) => (
                    <div key={hour} className={s.hour} style={{ top: yOf(hour * 60) }}>
                      {timeOf(hour * 60)}
                    </div>
                  ))}
                  <ol className={s.blocks}>
                    {agenda.map((task) => (
                      <Block
                        key={task.id}
                        task={task}
                        selected={task.id === focusTask?.id}
                        running={task.id === tide.session?.id}
                        held={placing?.id === task.id}
                        grab={drag.grab}
                        onSelect={setSelectedId}
                      />
                    ))}
                  </ol>
                  {placing !== null && placingTask !== undefined && placing.start !== null && (
                    <div
                      ref={ghost}
                      className={s.ghost}
                      style={{
                        transform: `translateY(${yOf(placing.start)}px)`,
                        height: (placingTask.minutes / 60) * HOUR,
                      }}
                      {...(byKeys
                        ? { ...placingSlider(tide, "vertical"), "data-grip": "" }
                        : { "aria-hidden": true })}
                      {...drag.grab({ ...placingTask, start: placing.start })}
                    >
                      <span>{spanOf(placing.start, placingTask.minutes)}</span>
                    </div>
                  )}
                  <div
                    className={s.now}
                    style={{ transform: `translateY(${yOf(nowMinutes)}px)` }}
                    aria-hidden="true"
                  >
                    <span>{timeOf(nowMinutes)}</span>
                  </div>
                </div>
              </div>
              {selected !== undefined && !byKeys && (
                <div className={s.phoneActions}>
                  <TaskActions
                    task={selected}
                    tide={tide}
                    editor={editor}
                    onMove={place}
                    onFocus={() => focus(selected.id)}
                  />
                </div>
              )}
            </section>

            <section className={s.focus} aria-labelledby="focus-title">
              <header className={s.columnHead}>
                <h2 id="focus-title">Focus</h2>
                {sessionTask === undefined || sessionTask.id === focusTask?.id ? (
                  <span className={s.state}>
                    {sessionTask === undefined
                      ? "Not running"
                      : tide.session?.running === true
                        ? "Running"
                        : "Paused"}
                  </span>
                ) : (
                  <button
                    type="button"
                    className={cx(s.state, s.stateLink)}
                    onClick={() => setSelectedId(sessionTask.id)}
                  >
                    {timerOf(leftOf(sessionTask))} on {sessionTask.title}
                  </button>
                )}
              </header>
              <FocusPanel task={focusTask} tide={tide} editor={editor} onMove={place} />
            </section>
          </div>
        )}

        <footer className={s.foot}>
          <div className={s.notice} data-problem={notice?.problem ?? false}>
            <p>
              <output>{notice?.text}</output>
            </p>
            {notice?.removed !== undefined && (
              <button type="button" className={s.undo} data-undo="" onClick={tide.restore}>
                Undo
              </button>
            )}
          </div>
          <div className={s.clock}>
            <label htmlFor="speed">
              <Switch.Root
                id="speed"
                checked={tide.fast}
                onCheckedChange={tide.setFast}
                className={s.toggle}
              >
                <Switch.Thumb className={s.thumb} />
              </Switch.Root>
              Run the day 60× faster
            </label>
            <span className={s.mono}>{clockOf(tide.now)}</span>
          </div>
        </footer>

        <nav className={s.tabs} aria-label="Views">
          {tabs.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-current={view === id ? "page" : undefined}
              onClick={() => setView(id)}
            >
              {label}
            </button>
          ))}
        </nav>
      </main>

      {drag.held !== null && placingTask !== undefined && (
        <div
          ref={drag.copy}
          className={s.copy}
          style={{ width: Math.min(drag.held.width, 320) }}
          aria-hidden="true"
        >
          {mark(placingTask.category)}
          <span>{placingTask.title}</span>
          <span className={s.mono}>
            {placing?.start == null ? lengthOf(placingTask.minutes) : timeOf(placing.start)}
          </span>
        </div>
      )}

      <TaskEditor
        tide={tide}
        editor={editor}
        container={root}
        className={s.editor}
        backdropClassName={s.backdrop}
        popupClassName={s.selectLayer}
        mark={mark}
        unscheduled="In the inbox"
      />
    </div>
  )
}
