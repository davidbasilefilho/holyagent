"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Progress } from "@base-ui/react/progress"
import { Toolbar } from "@base-ui/react/toolbar"
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconX,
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
  CATEGORY_ICON,
  FastForward,
  Hidden,
  NoticeLine,
  PlacingBar,
  Scroll,
  taskActions,
  TaskMenu,
  useHashView,
  useTaskMenu,
  useTimerControls,
} from "../../tide/parts"
import { type DaySummary, type Planner, usePlanner, weekTotals } from "../../tide/planner"
import { TaskDialog, useTaskDialog } from "../../tide/task-dialog"
import { amount, clock, countdown, progress, remaining, span, spokenSpan } from "../../tide/time"
import { focusOnTask, usePlacing } from "../../tide/use-placing"

import styles from "./river.module.css"

const WORDS = { schedule: "Set afloat", back: "Back to shelf" }

/** A task too short to carry its name wears it beside the block. */
const NARROW = 30

const Mark = ({ category }: { readonly category: CategoryId }) => {
  const Icon = CATEGORY_ICON[category]
  return (
    <span className={styles.mark} data-category={category}>
      <Icon size={18} stroke={1.75} aria-hidden="true" />
    </span>
  )
}

const placeStyle = (start: number, duration: number): CSSProperties =>
  ({ "--from": (start - DAY_START) / 60, "--length": duration / 60 }) as CSSProperties

/** Which narrow blocks put their name below, so two close neighbours never write over each other. */
const namesBelow = (tasks: ReadonlyArray<Task>) => {
  const below = new Set<string>()
  let last: Task | undefined
  for (const task of tasks) {
    if (task.duration > NARROW) continue
    const close = last !== undefined && (task.start ?? 0) - (last.start ?? 0) < 75
    if (close && last !== undefined && !below.has(last.id)) below.add(task.id)
    last = task
  }
  return below
}

/** The focus card: its water rises from left to right with the time that is focused. */
function FocusCard({ planner }: { readonly planner: Planner }) {
  const { focusTask: task, dispatch } = planner
  const { main, active, running, label, Icon, toggle, stop } = useTimerControls(planner)
  if (task === undefined)
    return (
      <section className={styles.card} aria-label="Focus">
        <p className={styles.calm}>The water is still. Add a task to focus on something.</p>
      </section>
    )
  const spent = remaining(task) === 0 && !task.done
  const minutes = Math.floor(task.focused / 60)
  const left = countdown(remaining(task))
  return (
    <section className={styles.card} aria-labelledby="river-focus">
      <div className={styles.band}>
        <div
          className={styles.water}
          style={{ translate: `${(progress(task) - 1) * 100}% 0` }}
          data-running={running}
          aria-hidden="true"
        >
          <span className={styles.shore} />
        </div>
        <div className={styles.reading}>
          <h2 id="river-focus" className={styles.focusTitle}>
            <Mark category={task.category} />
            {task.title}
          </h2>
          <p className={styles.timer} data-long={left.length > 5}>
            <Hidden>Time left: </Hidden>
            {left}
          </p>
          <Progress.Root
            className={styles.span}
            value={minutes}
            max={task.duration}
            getAriaValueText={() => `${minutes} of ${task.duration} minutes focused`}
            aria-label={`Focus on ${task.title}`}
          >
            <span>{task.start === null ? "On the shelf" : span(task.start, task.duration)}</span>
            <span>
              {minutes} of {task.duration} min
            </span>
          </Progress.Root>
        </div>
      </div>
      <div className={styles.controls}>
        <Button
          ref={main}
          className={styles.primary}
          disabled={task.done}
          onClick={spent ? () => dispatch({ type: "toggleDone", id: task.id }) : toggle}
        >
          {spent || task.done ? (
            <IconCheck size={20} aria-hidden="true" />
          ) : (
            <Icon size={20} aria-hidden="true" />
          )}
          {task.done ? "Done" : spent ? "Mark done" : label}
        </Button>
        {active ? (
          <>
            <Button className={styles.secondary} onClick={stop}>
              <IconPlayerStop size={20} aria-hidden="true" /> Stop
            </Button>
            <FastForward planner={planner} className={styles.round} theme={styles.theme} />
          </>
        ) : null}
        {spent ? (
          <Button
            className={styles.secondary}
            onClick={() => dispatch({ type: "extend", id: task.id })}
          >
            <IconPlus size={20} aria-hidden="true" /> 15 min
          </Button>
        ) : null}
      </div>
    </section>
  )
}

const CHART = { width: 560, height: 200, top: 34, side: 40 }

/** A curve through the points that never swings past them, like a swell. */
const swell = (points: ReadonlyArray<readonly [number, number]>) =>
  points
    .map(([x, y], index) => {
      const before = points[index - 1]
      if (before === undefined) return `M${x},${y}`
      const middle = (before[0] + x) / 2
      return `C${middle},${before[1]} ${middle},${y} ${x},${y}`
    })
    .join("")

function Swell({ week }: { readonly week: ReadonlyArray<DaySummary> }) {
  const { width, height, top, side } = CHART
  const most = Math.max(...week.map((day) => Math.max(day.planned, day.focused)))
  const x = (index: number) => side + (index * (width - 2 * side)) / (week.length - 1)
  const y = (minutes: number) => height - (minutes / most) * (height - top)
  const focused = week.map((day, index) => [x(index), y(day.focused)] as const)
  const planned = week.map((day, index) => [x(index), y(day.planned)] as const)
  const first = focused[0]
  const last = focused.at(-1)
  const shore =
    first === undefined || last === undefined ? "" : `L${width},${last[1]}V${height}H0V${first[1]}Z`
  return (
    <figure className={styles.chart}>
      <svg viewBox={`0 0 ${width} ${height + 28}`} aria-hidden="true">
        <path className={styles.area} d={`${swell(focused)}${shore}`} />
        <path className={styles.crest} d={swell(focused)} />
        <path className={styles.plan} d={swell(planned)} />
        {week.map((day, index) => (
          <g key={day.id}>
            <circle className={styles.drop} cx={x(index)} cy={y(day.focused)} r="5" />
            <text className={styles.day} x={x(index)} y={height + 20} textAnchor="middle">
              {day.short}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className={styles.legend}>
        <span data-line="focused">Focused</span>
        <span data-line="planned">Planned</span>
      </figcaption>
    </figure>
  )
}

/** The weekly review: a sheet that slides in from the side. */
function WeekSheet({
  planner,
  open,
  onClose,
}: {
  readonly planner: Planner
  readonly open: boolean
  readonly onClose: () => void
}) {
  const { week } = planner
  const totals = weekTotals(week)
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={`${styles.theme} ${styles.veil}`} />
        <Dialog.Popup className={`${styles.theme} ${styles.sheet}`}>
          <Scroll theme={styles.theme}>
            <div className={styles.sheetBody}>
              <header className={styles.sheetHead}>
                <Dialog.Title className={styles.sheetTitle}>The week</Dialog.Title>
                <Dialog.Close className={styles.round} aria-label="Close the week">
                  <IconX size={20} aria-hidden="true" />
                </Dialog.Close>
              </header>
              <Dialog.Description className={styles.summary}>
                From {TODAY.weekSpan} you focused for {amount(totals.focused)} of the{" "}
                {amount(totals.planned)} you planned, and finished {totals.done} of {totals.total}{" "}
                tasks.
              </Dialog.Description>
              <Swell week={week} />
              <table className={styles.days}>
                <thead>
                  <tr>
                    <th scope="col">Day</th>
                    <th scope="col">Focused</th>
                    <th scope="col">Planned</th>
                    <th scope="col">Done</th>
                  </tr>
                </thead>
                <tbody>
                  {week.map((day) => (
                    <tr key={day.id}>
                      <th scope="row">{day.today ? "Today" : day.name}</th>
                      <td>{amount(day.focused)}</td>
                      <td>{amount(day.planned)}</td>
                      <td>
                        {day.done} of {day.total}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Scroll>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Vision 2, Tide coming in: the day flows past as a river and focus is water that rises. */
export function River() {
  const planner = usePlanner()
  const { dispatch, placing, placingTask, running, session, minute, waiting, scheduled, today } =
    planner
  const { selected, notice } = planner
  const dialog = useTaskDialog()
  const menu = useTaskMenu()
  const [view, show] = useHashView(["day", "week"], "day")
  const surface = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)
  const actions = useRef<HTMLDivElement>(null)
  const { grab, ghost, lifted, overTray } = usePlacing({
    planner,
    surface,
    scroller,
    axis: "x",
    tray: shelf,
    minuteAt: ({ x }, box) => DAY_START + ((x - box.left) / box.width) * DAY_LENGTH,
  })

  const flow = (share: number) => () =>
    scroller.current?.scrollBy({ left: scroller.current.clientWidth * share })
  const flowToNow = (behavior?: ScrollBehavior) => {
    const box = scroller.current
    const line = surface.current?.querySelector<HTMLElement>("[data-now]")
    if (box === null || !line) return
    const left = line.offsetLeft - box.clientWidth * 0.26
    box.scrollTo(behavior === undefined ? { left } : { left, behavior })
  }
  useEffect(() => flowToNow("instant"), [])

  /** Picks a task, so its actions show; from the keyboard the focus follows to them. */
  const pick = (task: Task) => (event: React.MouseEvent) => {
    const same = selected?.id === task.id
    dispatch({ type: "select", id: same ? null : task.id })
    if (!same && event.detail === 0)
      requestAnimationFrame(() => actions.current?.querySelector("button")?.focus())
  }

  const below = namesBelow(scheduled)
  const lift = planner.tasks.find(({ id }) => id === lifted)
  const share = today.planned === 0 ? 0 : Math.min(1, today.focused / today.planned)

  return (
    <div className={`${styles.theme} ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.today}>
          {TODAY.weekday}, {TODAY.date} {TODAY.month}
        </h1>
        <div className={styles.tools}>
          <Button className={styles.secondary} onClick={() => show("week")}>
            <IconRipple size={20} aria-hidden="true" /> The week
          </Button>
          <Button className={styles.primary} onClick={dialog.add}>
            <IconPlus size={20} aria-hidden="true" /> Add task
          </Button>
        </div>
        <Progress.Root
          className={styles.level}
          value={Math.floor(today.focused)}
          max={Math.max(1, today.planned)}
          getAriaValueText={() => `${amount(today.focused)} of ${amount(today.planned)} focused`}
        >
          <Progress.Track className={styles.levelTrack}>
            <span
              className={styles.levelFill}
              style={{ translate: `${(share - 1) * 100}% 0` }}
              data-running={running}
            />
          </Progress.Track>
          <Progress.Label className={styles.levelText}>
            {amount(today.focused)} of {amount(today.planned)} focused
          </Progress.Label>
        </Progress.Root>
        <Toolbar.Root className={styles.flow} aria-label="Move along the day">
          <Toolbar.Button onClick={flow(-0.6)}>
            <IconChevronLeft size={20} aria-hidden="true" /> <span>Earlier</span>
          </Toolbar.Button>
          <Toolbar.Button onClick={() => flowToNow()}>Now</Toolbar.Button>
          <Toolbar.Button onClick={flow(0.6)}>
            <span>Later</span> <IconChevronRight size={20} aria-hidden="true" />
          </Toolbar.Button>
        </Toolbar.Root>
      </header>

      <main className={styles.main}>
        <section className={styles.river} aria-label="The day">
          <div ref={scroller} className={styles.scroller}>
            <div ref={surface} className={styles.track} data-loose={placing?.held === false}>
              <ul className={styles.hours} aria-hidden="true">
                {HOURS.map((hour) => (
                  <li key={hour} data-covered={Math.abs(minute - hour * 60 - 6) < 16}>
                    {clock(hour * 60)}
                  </li>
                ))}
              </ul>
              {scheduled
                .filter((task) => task.focused > 0)
                .map((task) => (
                  <span
                    key={task.id}
                    className={styles.deep}
                    style={
                      {
                        ...placeStyle(task.start ?? 0, task.duration),
                        "--share": progress(task),
                      } as CSSProperties
                    }
                    data-running={session?.taskId === task.id && running}
                    aria-hidden="true"
                  />
                ))}
              <div
                className={styles.now}
                style={placeStyle(minute, 0)}
                data-now=""
                data-running={running}
              >
                <span>
                  <Hidden>Now </Hidden>
                  {clock(minute)}
                </span>
              </div>
              <ul className={styles.blocks}>
                {scheduled.map((task, index) => {
                  const start = task.start ?? 0
                  const narrow = task.duration <= NARROW
                  return (
                    <li
                      key={`${task.id}-${start}`}
                      className={styles.berth}
                      style={
                        { ...placeStyle(start, task.duration), "--order": index } as CSSProperties
                      }
                    >
                      <Button
                        className={styles.block}
                        data-task={task.id}
                        data-category={task.category}
                        data-narrow={narrow}
                        data-done={task.done}
                        data-active={session?.taskId === task.id}
                        data-lifted={placing?.taskId === task.id}
                        aria-pressed={selected?.id === task.id}
                        onPointerDown={grab(task.id)}
                        onContextMenu={menu.openAt(task.id)}
                        onClick={pick(task)}
                      >
                        <span className={styles.hull}>
                          {task.done ? (
                            <span className={styles.mark} data-category={task.category}>
                              <IconCheck size={18} stroke={2.25} aria-hidden="true" />
                            </span>
                          ) : (
                            <Mark category={task.category} />
                          )}
                          {narrow ? null : (
                            <span className={styles.when} aria-hidden="true">
                              {span(start, task.duration)}
                            </span>
                          )}
                        </span>
                        <span className={styles.name} data-below={below.has(task.id)}>
                          {task.title}
                        </span>
                        <Hidden>
                          {`, ${CATEGORY_NAME[task.category]}, ${spokenSpan(start, task.duration)}${task.done ? ", done" : ""}`}
                        </Hidden>
                      </Button>
                    </li>
                  )
                })}
              </ul>
              {placing !== null && placingTask !== undefined && placing.start !== null ? (
                <div
                  className={styles.preview}
                  style={placeStyle(placing.start, placingTask.duration)}
                  data-preview=""
                  aria-hidden="true"
                >
                  <span>{span(placing.start, placingTask.duration)}</span>
                </div>
              ) : null}
            </div>
          </div>
          <div className={styles.waves} aria-hidden="true">
            <span />
            <span />
          </div>
        </section>

        <section className={styles.actions} aria-label="Actions">
          <div className={styles.say}>
            {notice === null && placing?.held !== false ? (
              <p>
                {selected === undefined
                  ? "Drag a task onto the water, or pick one to see its actions."
                  : selected.title}
              </p>
            ) : null}
            {placing?.held === false && placingTask !== undefined ? (
              <p>Where should {placingTask.title} float?</p>
            ) : null}
            <NoticeLine
              planner={planner}
              className={placing?.held === false ? styles.gone : styles.notice}
            />
          </div>
          {placing !== null && !placing.held ? (
            <PlacingBar
              planner={planner}
              className={styles.placing}
              earlier={<IconChevronLeft size={20} aria-hidden="true" />}
              later={<IconChevronRight size={20} aria-hidden="true" />}
            />
          ) : selected === undefined ? null : (
            <Toolbar.Root
              ref={actions}
              className={styles.bar}
              aria-label={`Actions for ${selected.title}`}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return
                dispatch({ type: "select", id: null })
                focusOnTask(selected.id)
              }}
            >
              {taskActions(planner, selected, WORDS, dialog.edit).map(
                ({ key, label, Icon, run }) => (
                  <Toolbar.Button key={key} onClick={run}>
                    <Icon size={20} stroke={1.75} aria-hidden="true" />
                    {label}
                  </Toolbar.Button>
                ),
              )}
            </Toolbar.Root>
          )}
        </section>

        <section
          ref={shelf}
          className={styles.shelf}
          data-over={overTray}
          aria-labelledby="river-shelf"
        >
          <h2 id="river-shelf" className={styles.heading}>
            On the shelf
          </h2>
          {waiting.length === 0 ? (
            <p className={styles.calm}>Everything is afloat. Add a task when something comes up.</p>
          ) : (
            <ul className={styles.chips}>
              {waiting.map((task) => (
                <li key={task.id}>
                  <Button
                    className={styles.chip}
                    data-task={task.id}
                    data-done={task.done}
                    data-lifted={placing?.taskId === task.id}
                    aria-pressed={selected?.id === task.id}
                    onPointerDown={grab(task.id)}
                    onContextMenu={menu.openAt(task.id)}
                    onClick={pick(task)}
                  >
                    <Mark category={task.category} />
                    <span className={styles.chipName}>{task.title}</span>
                    <Hidden>, {CATEGORY_NAME[task.category]},</Hidden>
                    <span className={styles.length}>{amount(task.duration)}</span>
                    {task.done ? <Hidden>, done</Hidden> : null}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <FocusCard planner={planner} />
      </main>

      {lift === undefined ? null : (
        <div ref={ghost} className={styles.ghost} aria-hidden="true">
          <Mark category={lift.category} />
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
        kindMark={(category) => <Mark category={category} />}
      />
      <WeekSheet planner={planner} open={view === "week"} onClose={() => show("day")} />
    </div>
  )
}
