"use client"

import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCheck,
  IconGripVertical,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { useRef, useState } from "react"

import {
  CATEGORY_NAMES,
  type CategoryId,
  scheduledOf,
  summarize,
  type Task,
  TODAY,
  waitingOf,
} from "../../tide/data"
import { TaskEditor, useEditor } from "../../tide/editor"
import { useMedia, useView } from "../../tide/hooks"
import { CarryBar, CATEGORY_ICONS, FastClock, Notice } from "../../tide/parts"
import { type Tide, useTide } from "../../tide/store"
import { clock, length, nextFree, readout, span } from "../../tide/time"
import { type Mover, useMove } from "../../tide/use-move"
import { angleOf, Dial, minuteAt } from "./dial"
import { WeekRings } from "./week-rings"

import s from "./nocturne.module.css"

const VIEWS = ["day", "week"] as const

const Mark = ({ category }: { readonly category: CategoryId }) => {
  const Icon = CATEGORY_ICONS[category]
  return (
    <span className={s.tone} data-category={category}>
      <Icon aria-hidden="true" size={18} />
    </span>
  )
}

/** The turn that brings an angle to the top by the shorter way round. */
const turnTo = (angle: number, turn: number) => turn + ((((-angle - turn) % 360) + 540) % 360) - 180

const Details = ({
  tide,
  mover,
  onEdit,
}: {
  readonly tide: Tide
  readonly mover: Mover
  readonly onEdit: (task: Task) => void
}) => {
  const task = tide.selected
  if (task === null) return <p className={s.hint}>Choose a task to see it here.</p>
  const free = task.start === null ? nextFree(tide.tasks, tide.minute, task.minutes, task.id) : null
  const running = tide.isRunning(task.id)
  const timedElsewhere = tide.timed !== null && tide.timed.id !== task.id
  return (
    <div className={s.details} data-category={task.category}>
      <h3>{task.title}</h3>
      <p>
        {CATEGORY_NAMES[task.category]}, {length(task.minutes)}
        <br />
        {task.start === null ? "Not on the ring yet" : span(task.start, task.minutes)},{" "}
        {length(Math.floor(task.focused / 60))} focused
      </p>
      <div className={s.detailActions}>
        {timedElsewhere && (
          <button type="button" onClick={() => tide.start(task.id)}>
            <IconPlayerPlay aria-hidden="true" size={18} /> Focus on this
          </button>
        )}
        <button type="button" onClick={() => tide.toggleDone(task.id)}>
          <IconCheck aria-hidden="true" size={18} /> {task.done ? "Not done" : "Done"}
        </button>
        {free !== null && (
          <button type="button" onClick={() => tide.place(task.id, free)}>
            <IconPlus aria-hidden="true" size={18} /> Set at {clock(free)}
          </button>
        )}
        <button {...mover.gripProps(task)}>
          <IconArrowsMove aria-hidden="true" size={18} /> Move
        </button>
        {task.start !== null && (
          <button type="button" onClick={() => tide.unplace(task.id)}>
            <IconArrowBackUp aria-hidden="true" size={18} /> Take off
          </button>
        )}
        <button type="button" onClick={() => onEdit(task)}>
          <IconPencil aria-hidden="true" size={18} /> Edit
        </button>
        <button type="button" onClick={() => tide.remove(task.id)}>
          <IconTrash aria-hidden="true" size={18} /> Remove
        </button>
      </div>
      {running && <p className="sr-only">Focus is running on this task.</p>}
    </div>
  )
}

/** The whole of vision 3. */
export const Nocturne = ({ font }: { readonly font: string }) => {
  const tide = useTide()
  const editor = useEditor()
  const [view, setView] = useView(VIEWS, "day")
  const narrow = useMedia("(max-width: 899px)")
  const dial = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)
  const waiting = waitingOf(tide.tasks)
  const agenda = scheduledOf(tide.tasks)
  const today = summarize(agenda)
  const running = tide.timer?.running === true

  // The ring turns so that the selected task sits at the top, and rests there until another is.
  const { selected } = tide
  const target =
    selected === null || selected.start === null
      ? null
      : angleOf(selected.start + selected.minutes / 2)
  const [turn, setTurn] = useState(target === null ? 0 : -target)
  const next = target === null ? turn : turnTo(target, turn)
  if (Math.abs(next - turn) > 0.01) setTurn(next)

  const mover = useMove({
    tide,
    onClash: "refuse",
    settle: null,
    spotAt: (x, y) => {
      const face = dial.current?.getBoundingClientRect()
      if (face === undefined) return null
      const unit = 1000 / face.width
      const minute = minuteAt(
        (x - face.left - face.width / 2) * unit,
        (y - face.top - face.height / 2) * unit,
        turn,
      )
      if (minute !== null) return minute
      const area = list.current?.getBoundingClientRect()
      return area !== undefined &&
        x >= area.left &&
        x <= area.right &&
        y >= area.top &&
        y <= area.bottom
        ? "waiting"
        : null
    },
    onLift: () => {
      if (narrow) dial.current?.scrollIntoView({ block: "nearest", behavior: "instant" })
    },
  })

  const details = <Details tide={tide} mover={mover} onEdit={editor.editTask} />

  return (
    <div className={`${s.root} ${s.theme} ${font}`}>
      <header className={s.header}>
        <h1>
          {TODAY.weekday}{" "}
          <span>
            {TODAY.date} {TODAY.month}
          </span>
        </h1>
        <nav className={s.views} aria-label="Day or week">
          <button
            type="button"
            aria-current={view === "day" ? "page" : undefined}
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
        <p className={s.sum}>
          {length(today.focused)} focused of {length(today.planned)}
        </p>
      </header>

      <main className={s.stage}>
        {view === "week" ? (
          <WeekRings tide={tide} />
        ) : (
          <div className={s.day}>
            <section
              ref={list}
              className={s.waiting}
              aria-labelledby="waiting-title"
              data-target={mover.move?.overWaiting ? "" : undefined}
            >
              <div className={s.sideHead}>
                <h2 id="waiting-title">Waiting</h2>
                <button type="button" className={s.ghostly} onClick={editor.addTask}>
                  <IconPlus aria-hidden="true" size={18} /> Add task
                </button>
              </div>
              <ul>
                {waiting.map((task) => (
                  <li
                    key={task.id}
                    className={s.item}
                    data-selected={selected?.id === task.id ? "" : undefined}
                    data-done={task.done ? "" : undefined}
                    {...mover.taskProps(task)}
                  >
                    <button
                      type="button"
                      className={s.itemName}
                      aria-pressed={selected?.id === task.id}
                      onClick={() => tide.select(task.id)}
                    >
                      <Mark category={task.category} />
                      <span>
                        {task.title}
                        <span className="sr-only">, {CATEGORY_NAMES[task.category]}</span>
                        <small>{length(task.minutes)}</small>
                      </span>
                    </button>
                    <button {...mover.gripProps(task)} className={s.grip}>
                      <IconGripVertical aria-hidden="true" size={18} />
                    </button>
                  </li>
                ))}
              </ul>
              {waiting.length === 0 && (
                <p className={s.hint}>Everything is on the ring. Add a task to plan more.</p>
              )}
              <FastClock tide={tide} className={s.fast} />
            </section>

            <section className={s.center} aria-label="The day as a ring">
              <Dial tide={tide} mover={mover} turn={turn} dialRef={dial} />
            </section>

            <section aria-labelledby="agenda-title">
              {narrow && details}
              <div className={s.sideHead}>
                <h2 id="agenda-title">Agenda</h2>
                <span>
                  {today.done} of {today.count} done
                </span>
              </div>
              <ol className={s.agenda}>
                {agenda.map((task) => (
                  <li key={task.id} data-done={task.done ? "" : undefined}>
                    <button
                      type="button"
                      aria-pressed={selected?.id === task.id}
                      onClick={() => tide.select(task.id)}
                    >
                      <span className={s.agendaTime}>{clock(task.start)}</span>
                      <span className={s.agendaDot} data-category={task.category}>
                        {(() => {
                          const Icon = task.done ? IconCheck : CATEGORY_ICONS[task.category]
                          return <Icon aria-hidden="true" size={16} />
                        })()}
                      </span>
                      <span className={s.agendaTitle}>{task.title}</span>
                      {task.done && <span className="sr-only">, done</span>}
                    </button>
                  </li>
                ))}
              </ol>
              {!narrow && details}
            </section>
          </div>
        )}
      </main>

      {(narrow || view === "week") && tide.timed !== null && (
        <aside className={s.mini} aria-label="Focus timer">
          <strong>{readout(tide.timed).value}</strong>
          <span>{tide.timed.title}</span>
          <button
            type="button"
            aria-label={running ? "Pause focus" : "Resume focus"}
            onClick={() => (running ? tide.pause() : tide.start(tide.timed?.id ?? ""))}
          >
            {running ? (
              <IconPlayerPause aria-hidden="true" size={20} />
            ) : (
              <IconPlayerPlay aria-hidden="true" size={20} />
            )}
          </button>
        </aside>
      )}

      {mover.move?.by === "pointer" && (
        <div ref={mover.ghostRef} className={s.ghost} aria-hidden="true">
          <Mark category={mover.move.task.category} /> {mover.move.task.title}
        </div>
      )}
      <CarryBar mover={mover} className={s.notice} />
      <Notice tide={tide} className={s.notice} />
      <TaskEditor
        tide={tide}
        editor={editor}
        theme={`${s.theme} ${s.editor} ${font}`}
        lengthAs="slide"
        mark={(category) => <Mark category={category} />}
      />
    </div>
  )
}
