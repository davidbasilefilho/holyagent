"use client"

import { Button } from "@base-ui/react/button"
import {
  IconArrowBackUp,
  IconCheck,
  IconClock,
  IconPencil,
  IconPlayerPlayFilled,
  IconPlus,
  IconCalendarWeek,
  IconRotate2,
  IconTrash,
} from "@tabler/icons-react"
import { useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { categoryName, type Task } from "../../tide/data"
import { FocusButtons, SpeedButton } from "../../tide/focus-buttons"
import { Placer } from "../../tide/placer"
import {
  clock,
  countdown,
  dayMonth,
  isScheduled,
  length,
  remaining,
  span,
  weekday,
} from "../../tide/plan"
import { TaskDialog, useEditor } from "../../tide/task-dialog"
import { Toasts, useToasts } from "../../tide/toasts"
import { type Planner, usePlanner } from "../../tide/use-planner"
import { type Tide, useTide, useToday, useView } from "../../tide/use-tide"
import { fonts } from "./fonts"
import { angleOf, Ring, timeAt, vars } from "./ring"
import { Week } from "./week"

import s from "./vision.module.css"

const skin = `${fonts} ${s.skin}`

const locate = (x: number, y: number) => {
  const time = timeAt(x, y)
  if (time !== null) return time
  const box = document.querySelector("[data-waiting]")?.getBoundingClientRect()
  return box !== undefined &&
    box.width > 0 &&
    x >= box.left &&
    x <= box.right &&
    y >= box.top &&
    y <= box.bottom
    ? "waiting"
    : null
}

/** The turn that brings an angle to the top of the ring, by the shorter way round. */
const turnTo = (from: number, angle: number) => {
  const difference = (((-angle - from) % 360) + 540) % 360
  return from + difference - 180
}

/**
 * How far the ring is turned: the chosen task sits at the top. While a task is being placed the
 * ring holds still, so the hours stay where the hand expects them.
 */
const useTurn = (selected: Task | undefined, held: boolean) => {
  const middle =
    selected === undefined || !isScheduled(selected) ? null : selected.start + selected.minutes / 2
  const [state, setState] = useState(() => ({
    middle,
    turn: middle === null ? 0 : turnTo(0, angleOf(middle)),
  }))
  if (!held && middle !== null && middle !== state.middle)
    setState({ middle, turn: turnTo(state.turn, angleOf(middle)) })
  return state.turn
}

/** The one readout in the middle: where a task would land, the time left, or the time of day. */
const Readout = ({ tide, planner }: { readonly tide: Tide; readonly planner: Planner }) => {
  const { current, timer } = tide
  const { preview } = planner
  if (preview !== null)
    return (
      <div className={s.readout} data-taken={preview.blocker !== undefined || undefined}>
        <p>{preview.task.title}</p>
        <p className={s.big}>{clock(preview.start)}</p>
        <p>
          {preview.blocker === undefined
            ? `lands here, until ${clock(preview.start + preview.task.minutes)}`
            : `overlaps ${preview.blocker.title}`}
        </p>
      </div>
    )
  if (current === undefined)
    return (
      <div className={s.readout}>
        <p>Every task is done</p>
        <p className={s.big}>{clock(tide.now)}</p>
        <p>now</p>
      </div>
    )
  return (
    <div className={s.readout}>
      <p>{current.title}</p>
      <p className={s.big} role="timer" aria-label="Time left">
        {countdown(remaining(current))}
      </p>
      <p>
        {timer?.running
          ? `left, ends at ${clock(tide.now + remaining(current) / 60)}`
          : timer === null
            ? "left to focus"
            : "left, paused"}
      </p>
    </div>
  )
}

/** Vision 3, Nocturne: the day as a ring at night, turned to whatever task is chosen. */
export const Vision = ({ builtOn }: { readonly builtOn: string }) => {
  const toasts = useToasts()
  const tide = useTide(toasts.notify)
  const today = useToday(builtOn)
  const [view] = useView(["day", "week"])
  const [pane, setPane] = useState<"waiting" | "agenda">("waiting")
  const editor = useEditor()
  const planner = usePlanner(tide, { locate, reach: 0, settle: null })
  const { current, selected } = tide
  const { preview } = planner
  const turn = useTurn(selected, preview !== null)
  const detail = selected ?? current

  return (
    <div className={`${s.root} ${skin}`} style={vars({ "--tick": `${tide.tick}ms` })}>
      <header className={s.header}>
        <h1>
          {weekday(today)} <span>{dayMonth(today)}</span>
        </h1>
        <nav aria-label="Views" className={s.nav}>
          <a href="#day" aria-current={view === "day" ? "page" : undefined}>
            <IconClock aria-hidden="true" size={18} />
            Day
          </a>
          <a href="#week" aria-current={view === "week" ? "page" : undefined}>
            <IconCalendarWeek aria-hidden="true" size={18} />
            Week
          </a>
        </nav>
        <Button className={s.add} data-focus-fallback onClick={editor.add}>
          <IconPlus aria-hidden="true" size={18} />
          Add task
        </Button>
      </header>

      {view === "week" ? (
        <main className={s.weekMain}>
          <Week tide={tide} today={today} />
        </main>
      ) : (
        <main className={s.main} data-pane={pane}>
          <section className={s.centre} aria-label="Today on the ring">
            <Ring tide={tide} planner={planner} turn={turn} />
            <Readout tide={tide} planner={planner} />
            <div className={s.controls}>
              {current !== undefined && (
                <FocusButtons tide={tide} task={current} main={s.start ?? ""} stop={s.stop ?? ""} />
              )}
              <SpeedButton tide={tide} className={s.speed ?? ""} />
            </div>
          </section>

          <div className={s.switch} role="toolbar" aria-label="List under the ring">
            <Button aria-pressed={pane === "waiting"} onClick={() => setPane("waiting")}>
              Waiting {tide.waiting.length}
            </Button>
            <Button aria-pressed={pane === "agenda"} onClick={() => setPane("agenda")}>
              Agenda {tide.scheduled.length}
            </Button>
          </div>

          <div className={s.column}>
            <section
              className={`${s.panel} ${s.waiting}`}
              data-waiting
              data-over={planner.overWaiting || undefined}
              aria-labelledby="waiting-title"
            >
              <h2 id="waiting-title" className={s.listTitle}>
                Waiting
              </h2>
              {tide.waiting.length === 0 ? (
                <p className={s.quietly}>
                  Nothing waits. Drag an arc here to take it off the ring.
                </p>
              ) : (
                <ul className={s.list}>
                  {tide.waiting.map((task) => (
                    <li
                      key={task.id}
                      data-kind={task.category}
                      data-done={task.done || undefined}
                      data-lifted={preview?.task.id === task.id || undefined}
                      data-chosen={selected?.id === task.id || undefined}
                    >
                      <button
                        type="button"
                        className={s.pick}
                        data-focus={task.id}
                        aria-pressed={selected?.id === task.id}
                        onClick={() => tide.select(task.id)}
                        {...planner.grip(task)}
                      >
                        <span className={s.badge}>
                          {task.done ? (
                            <IconCheck aria-hidden="true" size={18} />
                          ) : (
                            <CategoryIcon category={task.category} />
                          )}
                        </span>
                        <span className={s.name}>
                          {task.title}
                          <small>
                            {categoryName(task.category)}, {length(task.minutes)}
                            {task.done && ", done"}
                          </small>
                        </span>
                      </button>
                      <Button
                        className={s.small}
                        aria-label={`Place ${task.title} on the ring`}
                        title="Place on the ring"
                        onClick={() => planner.place(task.id)}
                      >
                        <IconRotate2 aria-hidden="true" size={18} />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <dl className={s.totals}>
              <div>
                <dt>Planned</dt>
                <dd>{length(tide.today.planned)}</dd>
              </div>
              <div>
                <dt>Focused</dt>
                <dd>{length(tide.today.focused)}</dd>
              </div>
              <div>
                <dt>Done</dt>
                <dd>
                  {tide.today.done} of {tide.today.total}
                </dd>
              </div>
            </dl>
          </div>

          <div className={s.column}>
            <section className={`${s.panel} ${s.agenda}`} aria-labelledby="agenda-title">
              <h2 id="agenda-title" className={s.listTitle}>
                Agenda
              </h2>
              <ol className={s.list}>
                {tide.scheduled.map((task) => (
                  <li
                    key={task.id}
                    data-kind={task.category}
                    data-done={task.done || undefined}
                    data-chosen={selected?.id === task.id || undefined}
                  >
                    <button
                      type="button"
                      className={s.pick}
                      aria-pressed={selected?.id === task.id}
                      onClick={() => tide.select(task.id)}
                    >
                      <span className={s.at}>{clock(task.start)}</span>
                      <span className={s.name}>{task.title}</span>
                      <CategoryIcon category={task.category} />
                      <span className="sr-only">
                        {categoryName(task.category)}
                        {task.done && ", done"}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>

            {detail !== undefined && (
              <section
                className={`${s.panel} ${s.detail}`}
                data-kind={detail.category}
                aria-label="Selected task"
              >
                <h2>{detail.title}</h2>
                <p className={s.quietly}>
                  {categoryName(detail.category)},{" "}
                  {isScheduled(detail)
                    ? span(detail.start, detail.minutes)
                    : `${length(detail.minutes)}, waiting`}
                </p>
                <div className={s.actions}>
                  {detail.id !== current?.id && (
                    <Button onClick={() => tide.start(detail.id)}>
                      <IconPlayerPlayFilled aria-hidden="true" size={18} />
                      Focus on this
                    </Button>
                  )}
                  <Button onClick={() => tide.toggleDone(detail.id)}>
                    <IconCheck aria-hidden="true" size={18} />
                    {detail.done ? "Reopen" : "Done"}
                  </Button>
                  <Button onClick={() => planner.place(detail.id)}>
                    <IconRotate2 aria-hidden="true" size={18} />
                    {detail.start === null ? "Place" : "Move"}
                  </Button>
                  {detail.start !== null && (
                    <Button onClick={() => tide.unschedule(detail.id)}>
                      <IconArrowBackUp aria-hidden="true" size={18} />
                      To waiting
                    </Button>
                  )}
                  <Button onClick={() => editor.edit(detail)}>
                    <IconPencil aria-hidden="true" size={18} />
                    Edit
                  </Button>
                  <Button onClick={() => tide.remove(detail.id)}>
                    <IconTrash aria-hidden="true" size={18} />
                    Remove
                  </Button>
                </div>
              </section>
            )}
          </div>
        </main>
      )}

      {planner.dragged !== undefined && (
        <div ref={planner.ghost} className={s.ghost} aria-hidden="true">
          <div data-kind={planner.dragged.category}>
            <CategoryIcon category={planner.dragged.category} />
            {planner.dragged.title}
          </div>
        </div>
      )}
      <Placer planner={planner} skin={skin} vertical={false} />
      <TaskDialog
        tide={tide}
        editor={editor}
        skin={skin}
        mark={(category) => <CategoryIcon category={category} />}
      />
      <Toasts toasts={toasts} skin={skin} />
    </div>
  )
}
