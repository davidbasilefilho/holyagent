"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconArrowsMove,
  IconCalendarPlus,
  IconCalendarWeek,
  IconCheck,
  IconClock,
  IconCurrentLocation,
  IconInbox,
  IconPencil,
  IconPlus,
  IconRotate,
  IconTimeline,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import type { CategoryId, Task } from "../../tide/data"
import {
  categoryName,
  DAY_END,
  DAY_START,
  TODAY,
  WEEK,
  WEEK_CATEGORIES,
  WEEK_TOTALS,
} from "../../tide/data"
import { scrollBehavior, useListGlide } from "../../tide/motion"
import {
  describeTask,
  Digits,
  DragGhost,
  Hidden,
  IconButton,
  MiniTimer,
  PlacingBar,
  SpeedToggle,
  taskActions,
  TimerControls,
  Toasts,
} from "../../tide/parts"
import { TaskEditor, useEditor } from "../../tide/task-editor"
import { clockTime, countdown, duration, progress, remaining, span } from "../../tide/time"
import { focusTask, usePlacing } from "../../tide/use-placing"
import { useTide } from "../../tide/use-tide"

import s from "./grid.module.css"

type View = "inbox" | "day" | "focus" | "week"

/** Pixels for an hour of the timeline; a quarter of an hour still holds a line of text. */
const HOUR = 72
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => index + 6)
const px = (minutes: number) => (minutes / 60) * HOUR
const top = (minutes: number) => px(minutes - DAY_START)

const Square = ({ category }: { readonly category: CategoryId }) => (
  <span className={s["square"]} data-category={category} aria-hidden="true" />
)

const NARROW = [
  { id: "inbox", label: "Inbox", icon: IconInbox },
  { id: "day", label: "Day", icon: IconTimeline },
  { id: "focus", label: "Focus", icon: IconClock },
  { id: "week", label: "Week", icon: IconCalendarWeek },
] as const

/** Vision 1: strict columns, hairline rules and one signal blue. */
export function Grid() {
  const tide = useTide()
  const editor = useEditor()
  const [view, setView] = useState<View>("day")
  const [quick, setQuick] = useState("")
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLOListElement>(null)
  const inbox = useRef<HTMLUListElement>(null)

  const placing = usePlacing(tide, {
    taken: "nearest",
    settle: { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    scroller,
    axis: "y",
    onBegin: () => setView("day"),
    locate: (x, y, _task, grab) => {
      const box = scroller.current?.getBoundingClientRect()
      const inner = track.current?.getBoundingClientRect()
      if (box === undefined || inner === undefined) return null
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
      return DAY_START + ((y - grab.y - inner.top) / HOUR) * 60
    },
  })
  useListGlide(inbox, tide.waiting.map(({ id }) => id).join(), {
    duration: 160,
    easing: "cubic-bezier(0.2, 0, 0, 1)",
  })

  const showMinute = (minutes: number, behavior: ScrollBehavior) =>
    scroller.current?.scrollTo({ top: top(minutes) - 96, behavior })

  // The timeline opens a little before the present moment, on a phone when its tab is opened too.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current || (scroller.current?.clientHeight ?? 0) === 0) return
    opened.current = true
    scroller.current?.scrollTo({ top: top(TODAY.clockStart / 60) - 96 })
  }, [view])

  // A place chosen with the keyboard stays in sight as it moves.
  const preview = placing.placing
  const keysStart = preview?.mode === "keys" ? preview.start : null
  useEffect(() => {
    const box = scroller.current
    if (keysStart === null || box === null) return
    const at = top(keysStart)
    if (at < box.scrollTop + 40 || at > box.scrollTop + box.clientHeight - 200)
      box.scrollTo({ top: at - box.clientHeight / 3, behavior: scrollBehavior() })
  }, [keysStart])

  const { selected, timed, totals, timer } = tide
  const addQuick = () => {
    const title = quick.trim()
    if (title === "") return
    tide.add({ title, category: "deep", minutes: 30, start: null })
    setQuick("")
  }

  return (
    <div className={`${s["theme"]} ${s["page"]}`} data-view={view}>
      <header className={s["head"]}>
        <h1 className={s["date"]}>
          {TODAY.weekday} {TODAY.day}
          <span>
            {TODAY.month} {TODAY.year}
          </span>
        </h1>
        <div className={s["corner"]}>
          <Link href="/" prefetch={false} className={s["brand"]}>
            Tide
          </Link>
          <ToggleGroup
            aria-label="View"
            className={s["switch"]}
            value={[view === "week" ? "week" : "day"]}
            onValueChange={([next]) => {
              if (next !== undefined) setView(next)
            }}
          >
            <Toggle value="day" className={s["switchItem"]}>
              Day
            </Toggle>
            <Toggle value="week" className={s["switchItem"]}>
              Week
            </Toggle>
          </ToggleGroup>
          <dl className={s["totals"]}>
            <div>
              <dt>Planned</dt>
              <dd>{duration(totals.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{duration(totals.focused)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {totals.done} of {totals.tasks}
              </dd>
            </div>
          </dl>
        </div>
      </header>

      <main className={s["columns"]}>
        <section className={s["inbox"]} aria-labelledby="v1-inbox" data-shelf="">
          <div className={s["columnHead"]}>
            <h2 id="v1-inbox">Inbox</h2>
            <span className={s["count"]}>{tide.waiting.length} waiting</span>
          </div>
          <form
            className={s["quick"]}
            onSubmit={(event) => {
              event.preventDefault()
              addQuick()
            }}
          >
            <input
              aria-label="New task, 30 minutes"
              placeholder="New task, 30 min"
              autoComplete="off"
              maxLength={80}
              value={quick}
              onChange={(event) => setQuick(event.target.value)}
            />
            <button type="submit" className={s["button"]}>
              <IconPlus size={16} stroke={2} aria-hidden="true" />
              Add
            </button>
          </form>
          <ul className={s["list"]} ref={inbox}>
            {tide.waiting.map((task) => (
              <li
                key={task.id}
                data-flip={task.id}
                data-selected={selected?.id === task.id}
                data-done={task.done}
                data-lifted={preview?.task.id === task.id}
                className={s["item"]}
                onPointerDown={placing.hold(task)}
              >
                <button
                  type="button"
                  data-task={task.id}
                  aria-pressed={selected?.id === task.id}
                  className={s["itemTitle"]}
                  onClick={() => tide.select(task.id)}
                >
                  {task.title}
                  {task.done ? <Hidden>, done</Hidden> : null}
                </button>
                <span className={s["meta"]}>
                  <Square category={task.category} />
                  {categoryName(task.category)}
                  <span className={s["mono"]}>{duration(task.minutes)}</span>
                </span>
                <span className={s["tools"]}>
                  <IconButton
                    label="Schedule"
                    detail={task.title}
                    icon={IconCalendarPlus}
                    className={s["tool"]}
                    tipClass={`${s["theme"]} ${s["tip"]}`}
                    onClick={() => placing.begin(task)}
                  />
                  <IconButton
                    label={task.done ? "Reopen" : "Done"}
                    detail={task.title}
                    icon={task.done ? IconRotate : IconCheck}
                    className={s["tool"]}
                    tipClass={`${s["theme"]} ${s["tip"]}`}
                    onClick={() => tide.toggleDone(task.id)}
                  />
                  <IconButton
                    label="Edit"
                    detail={task.title}
                    icon={IconPencil}
                    className={s["tool"]}
                    tipClass={`${s["theme"]} ${s["tip"]}`}
                    onClick={() => editor.edit(task)}
                  />
                  <IconButton
                    label="Remove"
                    detail={task.title}
                    icon={IconTrash}
                    className={s["tool"]}
                    tipClass={`${s["theme"]} ${s["tip"]}`}
                    onClick={() => {
                      const index = tide.waiting.findIndex(({ id }) => id === task.id)
                      const beside = tide.waiting[index + 1] ?? tide.waiting[index - 1]
                      tide.remove(task.id)
                      if (beside !== undefined) focusTask(beside.id)
                    }}
                  />
                </span>
              </li>
            ))}
          </ul>
          {tide.waiting.length === 0 ? (
            <p className={s["empty"]}>Nothing is waiting. Add a task, or drag one back here.</p>
          ) : null}
        </section>

        <section className={s["day"]} aria-labelledby="v1-day">
          <div className={s["columnHead"]}>
            <h2 id="v1-day">Day</h2>
            <button
              type="button"
              className={s["button"]}
              onClick={() => showMinute(tide.now, scrollBehavior())}
            >
              <IconCurrentLocation size={16} stroke={1.75} aria-hidden="true" />
              Go to now
            </button>
          </div>
          <section
            className={s["scroller"]}
            ref={scroller}
            // A region that scrolls has to be reachable with the keyboard.
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
            aria-label="Timeline, 06:00 to 24:00"
          >
            <div className={s["canvas"]} style={{ height: px(DAY_END - DAY_START) }}>
              <div aria-hidden="true">
                {HOURS.map((hour) => (
                  <div
                    key={hour}
                    className={s["hour"]}
                    data-near={Math.abs(hour * 60 - tide.now) < 11}
                    style={{ top: top(hour * 60) }}
                  >
                    <span>{clockTime(hour * 60)}</span>
                  </div>
                ))}
              </div>
              <ol className={s["track"]} ref={track}>
                {tide.scheduled.map((task) => (
                  <li
                    key={task.id}
                    data-block={task.id}
                    data-lifted={preview?.task.id === task.id}
                    className={s["slot"]}
                    style={{ top: top(task.start ?? 0), height: px(task.minutes) }}
                  >
                    <span className={s["band"]} aria-hidden="true">
                      <span
                        data-live={timer?.taskId === task.id}
                        style={{ transform: `scaleY(${progress(task)})` }}
                      />
                    </span>
                    <button
                      type="button"
                      data-task={task.id}
                      data-done={task.done}
                      data-short={task.minutes < 45}
                      aria-pressed={selected?.id === task.id}
                      className={s["block"]}
                      onPointerDown={placing.hold(task)}
                      onClick={() => tide.select(task.id)}
                    >
                      <Square category={task.category} />
                      <span className={s["blockTitle"]}>{task.title}</span>
                      <span className={s["blockKind"]}>{categoryName(task.category)}</span>
                      <span className={s["blockTime"]}>
                        {clockTime(task.start ?? 0)}
                        <span>–{clockTime((task.start ?? 0) + task.minutes)}</span>
                      </span>
                      <Hidden>
                        {task.done ? "done" : `${duration(remaining(task) / 60)} of focus left`}
                      </Hidden>
                    </button>
                  </li>
                ))}
                {preview !== null && preview.start !== null ? (
                  <li
                    className={s["preview"]}
                    aria-hidden="true"
                    style={{ top: top(preview.start), height: px(preview.task.minutes) }}
                  >
                    <span>{preview.task.title}</span>
                    <span className={s["mono"]}>{clockTime(preview.start)}</span>
                  </li>
                ) : null}
              </ol>
              <div className={s["now"]} style={{ top: top(tide.now) }}>
                <span>
                  <Hidden>Now </Hidden>
                  {clockTime(tide.now)}
                </span>
              </div>
            </div>
          </section>
          <PlacingBar
            api={placing}
            place="Place here"
            classes={{
              bar: s["placing"],
              text: s["placingText"],
              button: s["button"],
              primary: s["primary"],
            }}
          />
        </section>

        <section className={s["week"]} aria-labelledby="v1-week">
          <div className={s["columnHead"]}>
            <h2 id="v1-week">Last week</h2>
            <span className={s["count"]}>{WEEK_TOTALS.range}</span>
          </div>
          <table className={s["table"]}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Planned</th>
                <th scope="col">Focused</th>
                <th scope="col">Done</th>
                <th scope="col" className={s["barHead"]}>
                  Focused of planned
                </th>
              </tr>
            </thead>
            <tbody>
              {WEEK.map((day, index) => (
                <tr key={day.id} style={{ "--row": index } as CSSProperties}>
                  <th scope="row">
                    {day.weekday} <span>{day.day}</span>
                  </th>
                  <td>{duration(day.planned)}</td>
                  <td>{duration(day.focused)}</td>
                  <td>
                    {day.done}/{day.tasks.length}
                  </td>
                  <td className={s["barCell"]}>
                    <span
                      className={s["bar"]}
                      style={{ width: `${(day.planned / WEEK_TOTALS.mostPlanned) * 100}%` }}
                    >
                      <span style={{ width: `${(day.focused / day.planned) * 100}%` }} />
                    </span>
                    <Hidden>{Math.round((day.focused / day.planned) * 100)} percent</Hidden>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Week</th>
                <td>{duration(WEEK_TOTALS.planned)}</td>
                <td>{duration(WEEK_TOTALS.focused)}</td>
                <td>
                  {WEEK_TOTALS.done}/{WEEK_TOTALS.tasks}
                </td>
                <td className={s["barCell"]}>
                  {Math.round((WEEK_TOTALS.focused / WEEK_TOTALS.planned) * 100)}% of the plan
                </td>
              </tr>
            </tfoot>
          </table>
          <h3 className={s["subhead"]}>Where the focus went</h3>
          <ul className={s["kinds2"]}>
            {WEEK_CATEGORIES.map(({ id, name, focused }) => (
              <li key={id}>
                <Square category={id} />
                <span>{name}</span>
                <span className={s["mono"]}>{duration(focused)}</span>
                <span className={s["mono"]}>
                  {Math.round((focused / WEEK_TOTALS.focused) * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className={s["focus"]} aria-labelledby="v1-focus">
          <div className={s["columnHead"]}>
            <h2 id="v1-focus">Focus</h2>
            <SpeedToggle tide={tide} className={s["speed"]} />
          </div>
          {timed === undefined ? (
            <p className={s["empty"]}>Select a task on the day or in the inbox to time it.</p>
          ) : (
            <FocusPanel
              tide={tide}
              task={timed}
              actions={taskActions(timed, {
                tide,
                placing,
                edit: editor.edit,
                words: { place: "Schedule", unschedule: "To inbox" },
              }).filter(({ id }) => id !== "start")}
            />
          )}
        </section>
      </main>

      <div className={s["dock"]}>
        <MiniTimer
          tide={tide}
          onOpen={() => setView("focus")}
          classes={{
            strip: s["mini"],
            open: s["miniOpen"],
            primary: s["miniPrimary"],
            stop: s["miniStop"],
          }}
        />
        <ToggleGroup
          aria-label="Part of the planner"
          className={s["tabs"]}
          value={[view]}
          onValueChange={([next]) => {
            if (next !== undefined) setView(next)
          }}
        >
          {NARROW.map(({ id, label, icon: Icon }) => (
            <Toggle key={id} value={id} className={s["tab"]}>
              <Icon size={20} stroke={1.75} aria-hidden="true" />
              {label}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>

      <DragGhost api={placing} className={s["ghost"]}>
        {preview?.task.title}
        {preview?.start == null ? null : (
          <span className={s["mono"]}>{clockTime(preview.start)}</span>
        )}
      </DragGhost>
      <TaskEditor
        tide={tide}
        editor={editor}
        classes={s}
        mark={(category) => <Square category={category} />}
      />
      <Toasts
        classes={{
          viewport: `${s["theme"]} ${s["toasts"]}`,
          toast: s["toast"],
          undo: s["undo"],
        }}
      />
    </div>
  )
}

/** The timer: the task, its numerals, its band and what else can be done with it. */
function FocusPanel({
  tide,
  task,
  actions,
}: {
  readonly tide: ReturnType<typeof useTide>
  readonly task: Task
  readonly actions: ReturnType<typeof taskActions>
}) {
  const left = remaining(task)
  const figures = countdown(left).length
  return (
    <div className={s["panel"]}>
      <h3 className={s["panelTitle"]}>{task.title}</h3>
      <p className={s["meta"]}>
        <Square category={task.category} />
        {categoryName(task.category)}
        <span className={s["mono"]}>
          {task.start === null ? "In the inbox" : span(task.start, task.minutes)}
        </span>
      </p>
      <div className={s["numerals"]} style={{ "--figures": figures } as CSSProperties}>
        <Digits seconds={left} />
      </div>
      <div className={s["progress"]} aria-hidden="true">
        <span
          data-live={tide.timer?.taskId === task.id}
          style={{ transform: `scaleX(${progress(task)})` }}
        />
      </div>
      <p className={s["status"]}>
        <span>{duration(Math.floor(task.focused / 60))} focused</span>
        <span>of {duration(task.minutes)}</span>
      </p>
      <output className={s["finished"]}>
        {tide.finished?.id === task.id ? "The planned time is used up." : ""}
      </output>
      <div className={s["controls"]}>
        <TimerControls
          tide={tide}
          task={task}
          classes={{ primary: s["primary"], stop: s["button"] }}
          size={16}
        />
      </div>
      <h4 className={s["actionsHead"]}>
        Task <Hidden>{describeTask(task)}</Hidden>
      </h4>
      <ul className={s["actions"]}>
        {actions.map(({ id, label, icon: Icon, run }) => (
          <li key={id}>
            <button type="button" className={s["action"]} onClick={run}>
              {id === "move" ? (
                <IconArrowsMove size={16} stroke={1.75} aria-hidden="true" />
              ) : (
                <Icon size={16} stroke={1.75} aria-hidden="true" />
              )}
              {label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
