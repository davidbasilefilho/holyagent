"use client"

import { Button } from "@base-ui/react/button"
import {
  IconArrowBackUp,
  IconArrowsHorizontal,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlus,
  IconRipple,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { categoryName, DAY_END, DAY_START, HOURS, type Task } from "../../tide/data"
import { FocusButtons, SpeedButton } from "../../tide/focus-buttons"
import { Placer } from "../../tide/placer"
import {
  clock,
  countdown,
  dayMonth,
  length,
  progress,
  remaining,
  type Scheduled,
  span,
  weekday,
} from "../../tide/plan"
import { TaskDialog, useEditor } from "../../tide/task-dialog"
import { Toasts, useToasts } from "../../tide/toasts"
import { usePlanner } from "../../tide/use-planner"
import { mainAction, useTide, useToday, useView } from "../../tide/use-tide"
import { fonts } from "./fonts"
import { WeekSheet } from "./week"

import s from "./vision.module.css"

const vars = (values: Readonly<Record<`--${string}`, string | number>>) => values as CSSProperties

/** Where a time sits along the river, in hours from its source. */
const along = (minutes: number) => (minutes - DAY_START) / 60

const within = (box: DOMRect | undefined, x: number, y: number) =>
  box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

const locate = (x: number, y: number) => {
  const river = document.querySelector("[data-scroller]")?.getBoundingClientRect()
  const lane = document.querySelector("[data-timeline]")?.getBoundingClientRect()
  if (lane !== undefined && within(river, x, y))
    return DAY_START + ((x - lane.left) / lane.width) * (DAY_END - DAY_START)
  const shelf = document.querySelector("[data-shelf]")?.getBoundingClientRect()
  return within(shelf, x, y) ? "waiting" : null
}

const skin = `${fonts} ${s.skin}`

/** Vision 2, Tide Coming In: the day as a river, with the tasks afloat on it. */
export const Vision = ({ builtOn }: { readonly builtOn: string }) => {
  const toasts = useToasts()
  const tide = useTide(toasts.notify)
  const today = useToday(builtOn)
  const [view, setView] = useView(["day", "week"])
  const editor = useEditor()
  const planner = usePlanner(tide, {
    locate,
    reach: 30,
    settle: { duration: 620, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" },
    scroller: "[data-scroller]",
  })
  const { current, selected, timer } = tide
  const { preview } = planner
  const river = useRef<HTMLDivElement | null>(null)

  const drift = (to: (element: HTMLDivElement) => number) => {
    const element = river.current
    if (element === null) return
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches
    element.scrollTo({ left: to(element), behavior: calm ? "auto" : "smooth" })
  }
  const nowAt = (element: HTMLDivElement) =>
    ((tide.now - DAY_START) / (DAY_END - DAY_START)) * element.scrollWidth -
    element.clientWidth * 0.24

  useEffect(() => {
    if (river.current !== null) river.current.scrollLeft = nowAt(river.current)
    // The river opens at the present once; from then on only the person moves it.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  const block = (task: Scheduled, index: number) => (
    <li
      key={task.id}
      className={s.block}
      data-flip={task.id}
      data-kind={task.category}
      data-size={task.minutes <= 15 ? "small" : undefined}
      data-low={index % 2 === 1 || undefined}
      data-done={task.done || undefined}
      data-lifted={preview?.task.id === task.id || undefined}
      style={vars({
        "--at": along(task.start),
        "--span": task.minutes / 60,
        "--share": progress(task),
      })}
    >
      <button
        type="button"
        data-focus={task.id}
        aria-pressed={selected?.id === task.id}
        onClick={() => tide.select(task.id)}
        {...planner.grip(task)}
      >
        <span className={s.kind}>
          {task.done ? (
            <IconCheck aria-hidden="true" size={18} />
          ) : (
            <CategoryIcon category={task.category} />
          )}
          <span className={task.minutes < 60 ? "sr-only" : undefined}>
            {categoryName(task.category)}
          </span>
          {task.done && <span className="sr-only">done</span>}
        </span>
        <span className={s.name}>{task.title}</span>
        <span className={s.when}>
          {task.minutes < 45 ? clock(task.start) : span(task.start, task.minutes)}
        </span>
      </button>
    </li>
  )

  const chosen = selected === undefined ? undefined : mainAction(tide, selected)

  return (
    <div
      className={`${s.root} ${skin}`}
      data-active={timer !== null || undefined}
      style={vars({ "--tick": `${tide.tick}ms` })}
    >
      <header className={s.header}>
        <h1 className={s.date}>
          <span>{weekday(today)},</span> <span>{dayMonth(today)}</span>
        </h1>
        <div className={s.top}>
          <a className={s.quiet} href="#week">
            <IconRipple aria-hidden="true" size={20} />
            This week
          </a>
          <Button className={s.primary} data-focus-fallback onClick={editor.add}>
            <IconPlus aria-hidden="true" size={20} />
            Add task
          </Button>
        </div>
        <div className={s.level} aria-hidden="true">
          <i
            style={vars({
              "--share": Math.min(1, tide.today.focused / Math.max(1, tide.today.planned)),
            })}
          />
        </div>
        <p className={s.sum}>
          <b>{length(tide.today.focused)}</b> focused of {length(tide.today.planned)} planned,{" "}
          {tide.today.done} of {tide.today.total} done
        </p>
        <div className={s.steer} role="toolbar" aria-label="Move along the day">
          <Button
            className={s.quiet}
            onClick={() => drift((element) => element.scrollLeft - element.clientWidth * 0.6)}
          >
            <IconChevronLeft aria-hidden="true" size={18} />
            Earlier
          </Button>
          <Button className={s.quiet} onClick={() => drift(nowAt)}>
            Now
          </Button>
          <Button
            className={s.quiet}
            onClick={() => drift((element) => element.scrollLeft + element.clientWidth * 0.6)}
          >
            Later
            <IconChevronRight aria-hidden="true" size={18} />
          </Button>
        </div>
      </header>

      <main className={s.main}>
        <section className={s.river} aria-label="Today along the river">
          <div className={s.back} aria-hidden="true" />
          <div className={s.scroller} data-scroller ref={river}>
            <div className={s.lane} data-timeline>
              {HOURS.map((hour, index) => (
                <span key={hour} className={s.hour} style={vars({ "--at": index })}>
                  {clock(hour * 60)}
                </span>
              ))}
              {tide.scheduled
                .filter((task) => task.focused > 0)
                .map((task) => (
                  <i
                    key={task.id}
                    className={s.deep}
                    aria-hidden="true"
                    data-live={timer?.id === task.id || undefined}
                    style={vars({
                      "--at": along(task.start),
                      "--span": task.focused / 3600,
                    })}
                  />
                ))}
              <div className={s.now} style={vars({ "--at": along(tide.now) })}>
                <span>{clock(tide.now)}</span>
              </div>
              <ol className={s.blocks}>{tide.scheduled.map(block)}</ol>
              {preview !== null && (
                <div
                  className={s.preview}
                  data-preview
                  data-taken={preview.blocker !== undefined || undefined}
                  style={vars({
                    "--at": along(preview.start),
                    "--span": preview.task.minutes / 60,
                  })}
                >
                  <span>{clock(preview.start)}</span>
                  {preview.blocker !== undefined && <span>Taken</span>}
                </div>
              )}
            </div>
          </div>
          <div className={s.front} aria-hidden="true" />
        </section>

        <div className={s.deeds}>
          {selected === undefined || chosen === undefined ? (
            <p>Choose a block on the water or a chip on the shelf to act on it.</p>
          ) : (
            <div
              className={s.actions}
              role="toolbar"
              aria-label={`Actions for ${selected.title}`}
              key={selected.id}
            >
              <span className={s.subject}>{selected.title}</span>
              <Button onClick={() => tide.toggleDone(selected.id)}>
                <IconCheck aria-hidden="true" size={18} />
                {selected.done ? "Reopen" : "Done"}
              </Button>
              <Button onClick={chosen.run}>
                {chosen.state === "running" ? (
                  <IconPlayerPauseFilled aria-hidden="true" size={18} />
                ) : (
                  <IconPlayerPlayFilled aria-hidden="true" size={18} />
                )}
                {chosen.state === "idle" ? "Focus" : chosen.label}
              </Button>
              <Button onClick={() => planner.place(selected.id)}>
                <IconArrowsHorizontal aria-hidden="true" size={18} />
                {selected.start === null ? "Place" : "Move"}
              </Button>
              {selected.start !== null && (
                <Button
                  onClick={() => planner.travel(selected.id, () => tide.unschedule(selected.id))}
                >
                  <IconArrowBackUp aria-hidden="true" size={18} />
                  To shelf
                </Button>
              )}
              <Button onClick={() => editor.edit(selected)}>
                <IconPencil aria-hidden="true" size={18} />
                Edit
              </Button>
              <Button onClick={() => tide.remove(selected.id)}>
                <IconTrash aria-hidden="true" size={18} />
                Remove
              </Button>
            </div>
          )}
        </div>

        <div className={s.bank}>
          <section
            className={s.shelf}
            data-shelf
            data-over={planner.overWaiting || undefined}
            aria-labelledby="shelf-title"
          >
            <h2 id="shelf-title">
              On the shelf <span>{tide.waiting.length}</span>
            </h2>
            {tide.waiting.length === 0 ? (
              <p className={s.empty}>The shelf is clear. Bring a block back here to let it wait.</p>
            ) : (
              <ul className={s.chips}>
                {tide.waiting.map((task) => (
                  <li
                    key={task.id}
                    data-flip={task.id}
                    data-kind={task.category}
                    data-done={task.done || undefined}
                    data-lifted={preview?.task.id === task.id || undefined}
                  >
                    <button
                      type="button"
                      data-focus={task.id}
                      aria-pressed={selected?.id === task.id}
                      onClick={() => tide.select(task.id)}
                      {...planner.grip(task)}
                    >
                      {task.done ? (
                        <IconCheck aria-hidden="true" size={18} />
                      ) : (
                        <CategoryIcon category={task.category} />
                      )}
                      <span className="sr-only">{categoryName(task.category)}</span>
                      <span className={s.name}>{task.title}</span>
                      {task.done && <span className="sr-only">done</span>}
                      <span className={s.when}>{length(task.minutes)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={s.focus} aria-labelledby="focus-title">
            {current === undefined ? (
              <h2 id="focus-title">Everything is done for today</h2>
            ) : (
              <>
                <div className={s.about}>
                  <h2 id="focus-title">{current.title}</h2>
                  <p>
                    {current.start === null
                      ? `${length(current.minutes)}, waiting on the shelf`
                      : `${span(current.start, current.minutes)}, ${length(current.minutes)}`}
                  </p>
                </div>
                <div className={s.controls}>
                  <FocusButtons
                    tide={tide}
                    task={current}
                    main={s.primary ?? ""}
                    stop={s.quiet ?? ""}
                  />
                </div>
                <div className={s.basin} key={current.id}>
                  <i
                    className={s.fill}
                    aria-hidden="true"
                    data-live={timer?.running || undefined}
                    style={vars({ "--share": progress(current) })}
                  />
                  <p className={s.timer} role="timer" aria-label="Time left">
                    {countdown(remaining(current))}
                  </p>
                  <p className={s.tideline}>
                    <span>{length(Math.floor(current.focused / 60))} in</span>
                    <span>
                      {timer?.running
                        ? `High water at ${clock(tide.now + remaining(current) / 60)}`
                        : timer === null
                          ? "Not running"
                          : "Paused"}
                    </span>
                    <SpeedButton tide={tide} className={s.speed ?? ""} />
                  </p>
                </div>
              </>
            )}
          </section>
        </div>
      </main>

      {tide.active !== undefined && (
        <aside className={s.strip} aria-label="Focus in progress">
          <i
            className={s.fill}
            aria-hidden="true"
            data-live={timer?.running || undefined}
            style={vars({ "--share": progress(tide.active) })}
          />
          <span className={s.name}>{tide.active.title}</span>
          <span className={s.timer}>{countdown(remaining(tide.active))}</span>
          <Button className={s.quiet} onClick={timer?.running ? tide.pause : tide.resume}>
            {timer?.running ? "Pause" : "Resume"}
          </Button>
        </aside>
      )}

      {planner.dragged !== undefined && (
        <div ref={planner.ghost} className={s.ghost} aria-hidden="true">
          <Ghost task={planner.dragged} />
        </div>
      )}
      <Placer planner={planner} skin={skin} vertical={false} />
      <TaskDialog
        tide={tide}
        editor={editor}
        skin={skin}
        mark={(category) => <CategoryIcon category={category} />}
      />
      <WeekSheet
        tide={tide}
        today={today}
        open={view === "week"}
        close={() => setView("day")}
        skin={skin}
      />
      <Toasts toasts={toasts} skin={skin} />
    </div>
  )
}

const Ghost = ({ task }: { readonly task: Task }) => (
  <div data-kind={task.category}>
    <CategoryIcon category={task.category} />
    {task.title}
    <span className={s.when}>{length(task.minutes)}</span>
  </div>
)
