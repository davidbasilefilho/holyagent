"use client"

import { Button } from "@base-ui/react/button"
import { Progress } from "@base-ui/react/progress"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCalendarPlus,
  IconCheck,
  IconClock,
  IconInbox,
  IconPlayerStop,
  IconPlus,
  IconRotate,
  IconTable,
  IconTimeline,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef } from "react"

import {
  type CategoryId,
  CATEGORY_NAME,
  DAY_LENGTH,
  DAY_START,
  HOURS,
  type Task,
  TODAY,
} from "../../tide/data"
import {
  FastForward,
  Hidden,
  IconButton,
  NoticeLine,
  PlacingBar,
  Scroll,
  TaskMenu,
  useHashView,
  useTaskMenu,
  useTimerControls,
} from "../../tide/parts"
import {
  type DaySummary,
  focusByCategory,
  type Planner,
  usePlanner,
  weekTotals,
} from "../../tide/planner"
import { TaskDialog, useTaskDialog } from "../../tide/task-dialog"
import {
  amount,
  clock,
  countdown,
  hoursMinutes,
  progress,
  remaining,
  span,
  spokenSpan,
} from "../../tide/time"
import { usePlacing } from "../../tide/use-placing"

import styles from "./grid.module.css"

const WORDS = { schedule: "Schedule", back: "Back to inbox" }

const VIEWS = ["day", "inbox", "focus", "week"] as const
type View = (typeof VIEWS)[number]

const TABS = [
  { view: "inbox", label: "Inbox", Icon: IconInbox },
  { view: "day", label: "Day", Icon: IconTimeline },
  { view: "focus", label: "Focus", Icon: IconClock },
  { view: "week", label: "Week", Icon: IconTable },
] as const

const Square = ({ category }: { readonly category: CategoryId }) => (
  <span className={styles.square} data-category={category} aria-hidden="true" />
)

const Hours = ({ text }: { readonly text: string }) => <span className={styles.hours}>{text}</span>

/** Where a span sits on the timeline, in hours for the style sheet to scale. */
const placeStyle = (start: number, duration: number): CSSProperties =>
  ({ "--from": (start - DAY_START) / 60, "--length": duration / 60 }) as CSSProperties

function ViewSwitch({
  view,
  onShow,
  tabs,
  className,
}: {
  readonly view: View
  readonly onShow: (view: View) => void
  readonly tabs: ReadonlyArray<(typeof TABS)[number]>
  readonly className: string | undefined
}) {
  return (
    <nav className={className} aria-label="Views">
      <ToggleGroup
        className={styles.switch}
        value={[view]}
        onValueChange={([next]) => {
          const found = VIEWS.find((name) => name === next)
          if (found !== undefined) onShow(found)
        }}
      >
        {tabs.map(({ view: name, label, Icon }) => (
          <Toggle key={name} className={styles.tab} value={name}>
            <Icon size={20} stroke={1.75} aria-hidden="true" />
            {label}
          </Toggle>
        ))}
      </ToggleGroup>
    </nav>
  )
}

/** The timer: what is in focus, how much is left and the control that starts it. */
function Timer({ planner, task }: { readonly planner: Planner; readonly task: Task }) {
  const { dispatch } = planner
  const { main, active, running, label, Icon, toggle, stop } = useTimerControls(planner)
  const left = countdown(remaining(task))
  const spent = remaining(task) === 0 && !task.done
  const minutes = Math.floor(task.focused / 60)
  return (
    <div className={styles.focus}>
      <h3 className={styles.focusTitle}>
        <Square category={task.category} />
        {task.title}
      </h3>
      <p className={styles.meta}>
        {task.start === null ? "Not scheduled" : <Hours text={span(task.start, task.duration)} />}
        {`, ${amount(task.duration)}`}
      </p>
      <p className={styles.timer} data-long={left.length > 5} data-running={running}>
        <Hidden>Time left: </Hidden>
        {left}
      </p>
      <Progress.Root
        value={minutes}
        max={task.duration}
        getAriaValueText={() => `${minutes} of ${task.duration} minutes focused`}
        aria-label={`Focus on ${task.title}`}
      >
        <Progress.Track className={styles.track} data-running={running}>
          <span className={styles.band} style={{ scale: `${progress(task)} 1` }} />
        </Progress.Track>
      </Progress.Root>
      <p className={styles.meta}>
        {minutes} of {task.duration} min focused
      </p>
      <div className={styles.controls}>
        <Button
          ref={main}
          className={styles.primary}
          onClick={spent ? () => dispatch({ type: "toggleDone", id: task.id }) : toggle}
          disabled={task.done}
        >
          {spent || task.done ? (
            <IconCheck size={18} aria-hidden="true" />
          ) : (
            <Icon size={18} aria-hidden="true" />
          )}
          {task.done ? "Done" : spent ? "Mark done" : label}
        </Button>
        {active ? (
          <>
            <Button className={styles.secondary} onClick={stop}>
              <IconPlayerStop size={18} aria-hidden="true" /> Stop
            </Button>
            <FastForward planner={planner} className={styles.icon} theme={styles.theme} />
          </>
        ) : spent ? (
          <Button
            className={styles.secondary}
            onClick={() => dispatch({ type: "extend", id: task.id })}
          >
            <IconPlus size={18} aria-hidden="true" /> 15 min
          </Button>
        ) : (
          <Button
            className={styles.secondary}
            onClick={() => dispatch({ type: "toggleDone", id: task.id })}
          >
            {task.done ? (
              <IconRotate size={18} aria-hidden="true" />
            ) : (
              <IconCheck size={18} aria-hidden="true" />
            )}
            {task.done ? "Reopen" : "Mark done"}
          </Button>
        )}
      </div>
    </div>
  )
}

function FocusColumn({ planner }: { readonly planner: Planner }) {
  const { focusTask, upNext, today, session, running } = planner
  return (
    <section className={styles.column} data-pane="focus" aria-labelledby="grid-focus">
      <div className={styles.head}>
        <h2 id="grid-focus">Focus</h2>
        <span className={styles.meta}>
          {session === null ? "Not running" : running ? "Running" : "Paused"}
        </span>
      </div>
      <div className={styles.focusBody}>
        {focusTask === undefined ? (
          <p className={styles.empty}>Nothing is left to focus on. Add a task to go on.</p>
        ) : (
          <Timer planner={planner} task={focusTask} />
        )}
        <div className={styles.group}>
          <h3 className={styles.small}>Up next</h3>
          {upNext.length === 0 ? (
            <p className={styles.meta}>Nothing more is scheduled today.</p>
          ) : (
            <ul className={styles.plain}>
              {upNext.slice(0, 3).map((next) => (
                <li key={next.id} className={styles.next}>
                  <Hours text={clock(next.start ?? 0)} />
                  <span>{next.title}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <dl className={styles.sums}>
          <div>
            <dt>Planned today</dt>
            <dd>{amount(today.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{amount(today.focused)}</dd>
          </div>
          <div>
            <dt>Tasks done</dt>
            <dd>
              {today.done} of {today.total}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  )
}

const share = ({ focused, planned }: DaySummary) =>
  planned === 0 ? 0 : Math.round((focused / planned) * 100)

/** The week as a table: a row for each day with its bar, and where the focus went. */
function Week({ planner }: { readonly planner: Planner }) {
  const { week } = planner
  const totals = weekTotals(week)
  const longest = Math.max(...week.map((day) => Math.max(day.planned, day.focused)))
  const kinds = focusByCategory(week)
  const most = kinds[0]?.minutes ?? 1
  return (
    <Scroll theme={styles.theme}>
      <section className={styles.week} aria-label="The week in review">
        <div className={styles.column}>
          <div className={styles.head}>
            <h2>Days compared</h2>
            <p className={styles.key} aria-hidden="true">
              <span data-key="focused" /> Focused <span data-key="planned" /> Planned
            </p>
          </div>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col" className={styles.barCell}>
                  <Hidden>Focused against planned</Hidden>
                </th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {week.map((day, index) => (
                <tr key={day.id} data-today={day.today}>
                  <th scope="row">
                    <span className={styles.full}>{day.name}</span>
                    <span className={styles.brief}>{day.short}</span>{" "}
                    <span className={styles.date}>{day.today ? "Today" : day.date}</span>
                  </th>
                  <td className={styles.barCell}>
                    <span
                      className={styles.planned}
                      style={{ inlineSize: `${(day.planned / longest) * 100}%` }}
                    >
                      <span
                        className={styles.focused}
                        style={
                          {
                            "--share": Math.min(1, share(day) / 100),
                            "--order": index,
                          } as CSSProperties
                        }
                      />
                    </span>
                    <Hidden>{share(day)}% of the plan</Hidden>
                  </td>
                  <td>{hoursMinutes(day.focused)}</td>
                  <td>{hoursMinutes(day.planned)}</td>
                  <td>
                    {day.done} of {day.total}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Week</th>
                <td className={styles.barCell}>
                  {Math.round((totals.focused / totals.planned) * 100)}% of the plan focused
                </td>
                <td>{hoursMinutes(totals.focused)}</td>
                <td>{hoursMinutes(totals.planned)}</td>
                <td>
                  {totals.done} of {totals.total}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className={styles.column}>
          <div className={styles.head}>
            <h2>Where the focus went</h2>
          </div>
          <ul className={styles.kinds}>
            {kinds.map(({ category, minutes }, index) => (
              <li key={category}>
                <Square category={category} />
                <span>{CATEGORY_NAME[category]}</span>
                <span className={styles.figure}>{amount(minutes)}</span>
                <span
                  className={styles.kindBar}
                  style={{ "--share": minutes / most, "--order": index } as CSSProperties}
                />
              </li>
            ))}
          </ul>
        </div>
      </section>
    </Scroll>
  )
}

/** Vision 1, Grid: three open columns under a large date, and one signal blue. */
export function Grid() {
  const planner = usePlanner()
  const { dispatch, placing, placingTask, running, session, focusTask, minute, waiting } = planner
  const dialog = useTaskDialog()
  const menu = useTaskMenu()
  const [view, show] = useHashView(VIEWS, "day")
  const surface = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)
  const { grab, ghost, lifted, overTray } = usePlacing({
    planner,
    surface,
    scroller,
    tray: inbox,
    minuteAt: ({ y }, box) => DAY_START + ((y - box.top) / box.height) * DAY_LENGTH,
  })

  const jumpToNow = (behavior?: ScrollBehavior) => {
    const box = scroller.current
    const hour = surface.current?.querySelector<HTMLElement>("[data-present]")
    if (box === null || !hour) return
    // The hour before the present one heads the column.
    const top = hour.offsetTop - hour.offsetHeight
    box.scrollTo(behavior === undefined ? { top } : { top, behavior })
  }
  const week = view === "week"
  useEffect(() => {
    if (view === "day") jumpToNow("instant")
  }, [view])

  // On a phone the timeline is a tab of its own: a task on its way there brings it up.
  const placingId = placing?.taskId
  useEffect(() => {
    if (placingId !== undefined) show("day")
  }, [placingId, show])

  const lift = planner.tasks.find(({ id }) => id === lifted)
  const openMenu = (task: Task) => (event: React.MouseEvent<HTMLElement>) => {
    dispatch({ type: "select", id: task.id })
    menu.openFrom(task.id)(event)
  }

  return (
    <div className={`${styles.theme} ${styles.page}`} data-view={view}>
      <header className={styles.header}>
        <h1 className={styles.today}>
          {week ? `Week ${TODAY.week}` : `${TODAY.weekday} ${TODAY.date}`}{" "}
          <span>{week ? TODAY.weekSpan : `${TODAY.month} ${TODAY.year}`}</span>
        </h1>
        <div className={styles.tools}>
          <ViewSwitch
            className={styles.topNav}
            view={week ? "week" : "day"}
            onShow={show}
            tabs={TABS.filter((tab) => tab.view === "day" || tab.view === "week")}
          />
          <Button className={styles.primary} onClick={dialog.add}>
            <IconPlus size={18} aria-hidden="true" /> Add task
          </Button>
        </div>
      </header>

      <main className={styles.main}>
        {week ? (
          <Week planner={planner} />
        ) : (
          <div className={styles.columns}>
            <section
              ref={inbox}
              className={styles.column}
              data-pane="inbox"
              data-over={overTray}
              aria-labelledby="grid-inbox"
            >
              <div className={styles.head}>
                <h2 id="grid-inbox">Inbox</h2>
                <span className={styles.meta}>
                  {waiting.filter((task) => !task.done).length} waiting
                </span>
              </div>
              {waiting.length === 0 ? (
                <p className={styles.empty}>Every task has its place in the day.</p>
              ) : (
                <ul className={styles.inbox}>
                  {waiting.map((task) => (
                    <li
                      key={task.id}
                      className={styles.row}
                      data-lifted={lifted === task.id}
                      data-done={task.done}
                    >
                      <Button
                        className={styles.rowMain}
                        data-task={task.id}
                        aria-haspopup="menu"
                        onClick={openMenu(task)}
                        onPointerDown={grab(task.id)}
                        onContextMenu={menu.openAt(task.id)}
                      >
                        <Square category={task.category} />
                        <span className={styles.title}>{task.title}</span>
                        <span className={styles.meta}>
                          {CATEGORY_NAME[task.category]}, {amount(task.duration)}
                          {task.done ? ", done" : ""}
                        </span>
                      </Button>
                      <IconButton
                        className={styles.icon}
                        theme={styles.theme}
                        label={`Schedule ${task.title}`}
                        onClick={() => dispatch({ type: "begin", id: task.id, held: false })}
                      >
                        <IconCalendarPlus size={20} stroke={1.75} aria-hidden="true" />
                      </IconButton>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={styles.column} data-pane="day" aria-labelledby="grid-day">
              <div className={styles.head}>
                <h2 id="grid-day">Day</h2>
                <Button className={styles.quiet} onClick={() => jumpToNow()}>
                  Jump to now
                </Button>
              </div>
              <div ref={scroller} className={styles.scroller}>
                <div ref={surface} className={styles.timeline} data-loose={placing?.held === false}>
                  <ul className={styles.hourList} aria-hidden="true">
                    {HOURS.map((hour) => (
                      <li
                        key={hour}
                        data-past={hour * 60 + 60 <= minute}
                        data-present={Math.floor(minute / 60) === hour ? "" : undefined}
                        data-covered={minute > hour * 60 - 4 && minute < hour * 60 + 26}
                      >
                        <Hours text={clock(hour * 60)} />
                      </li>
                    ))}
                  </ul>
                  <ul className={styles.blocks}>
                    {planner.scheduled.map((task) => {
                      const start = task.start ?? 0
                      const active = session?.taskId === task.id
                      return (
                        <li
                          key={`${task.id}-${start}`}
                          className={styles.block}
                          style={placeStyle(start, task.duration)}
                          data-done={task.done}
                          data-active={active}
                          data-lifted={placing?.taskId === task.id}
                          data-short={task.duration < 30}
                          data-crossed={
                            minute < start || minute > start + 20
                              ? undefined
                              : task.focused > 600
                                ? "filled"
                                : "open"
                          }
                        >
                          <span
                            className={styles.fill}
                            style={{ scale: `1 ${progress(task)}` }}
                            data-running={active && running}
                          />
                          <Button
                            className={styles.blockMain}
                            data-task={task.id}
                            aria-haspopup="menu"
                            onClick={openMenu(task)}
                            onPointerDown={grab(task.id)}
                            onContextMenu={menu.openAt(task.id)}
                          >
                            <Square category={task.category} />
                            <span className={styles.title}>{task.title}</span>
                            <Hidden>
                              {`, ${CATEGORY_NAME[task.category]}, ${spokenSpan(start, task.duration)}${task.done ? ", done" : ""}`}
                            </Hidden>
                            <span className={styles.when} aria-hidden="true">
                              <Hours text={span(start, task.duration)} />
                            </span>
                          </Button>
                          {task.duration < 30 ? null : (
                            <IconButton
                              className={styles.check}
                              theme={styles.theme}
                              label={task.done ? `Reopen ${task.title}` : `Mark ${task.title} done`}
                              onClick={() => dispatch({ type: "toggleDone", id: task.id })}
                            >
                              <IconCheck size={16} stroke={2} aria-hidden="true" />
                            </IconButton>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                  <div
                    className={styles.now}
                    style={placeStyle(minute, 0)}
                    data-now=""
                    data-running={running}
                  >
                    <Hidden>Now</Hidden>
                    <Hours text={clock(minute)} />
                  </div>
                  {placing !== null && placingTask !== undefined && placing.start !== null ? (
                    <div
                      className={styles.preview}
                      style={placeStyle(placing.start, placingTask.duration)}
                      data-preview=""
                      aria-hidden="true"
                    >
                      <span className={styles.title}>{placingTask.title}</span>
                      <Hours text={span(placing.start, placingTask.duration)} />
                    </div>
                  ) : null}
                </div>
              </div>
              {placing !== null && !placing.held ? (
                <PlacingBar planner={planner} className={styles.placing} />
              ) : null}
            </section>

            <FocusColumn planner={planner} />
          </div>
        )}
      </main>

      <footer className={styles.footer}>
        <NoticeLine planner={planner} className={styles.notice} />
        {session !== null && focusTask !== undefined ? (
          <div className={styles.strip}>
            <Hours text={countdown(remaining(focusTask))} />
            <span className={styles.title}>{focusTask.title}</span>
            <Button
              className={styles.secondary}
              onClick={() => dispatch({ type: running ? "pause" : "resume" })}
            >
              {running ? "Pause" : "Resume"}
            </Button>
          </div>
        ) : null}
        <ViewSwitch className={styles.bottomNav} view={view} onShow={show} tabs={TABS} />
      </footer>

      {lift === undefined ? null : (
        <div ref={ghost} className={styles.ghost} aria-hidden="true">
          <Square category={lift.category} />
          {lift.title}
        </div>
      )}
      <TaskMenu
        planner={planner}
        menu={menu}
        words={WORDS}
        onEdit={dialog.edit}
        theme={styles.theme}
      />
      <TaskDialog
        planner={planner}
        dialog={dialog}
        theme={styles.theme}
        kindMark={(category) => <Square category={category} />}
      />
    </div>
  )
}
