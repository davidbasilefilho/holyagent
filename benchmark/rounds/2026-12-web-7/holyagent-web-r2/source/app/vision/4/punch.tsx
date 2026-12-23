"use client"

import {
  IconArrowsMove,
  IconCheck,
  IconGripVertical,
  IconPencil,
  IconPlus,
  IconX,
} from "@tabler/icons-react"
import { type FormEvent, useRef, useState } from "react"

import {
  CATEGORY_NAMES,
  scheduledOf,
  SLOT,
  summarize,
  type Task,
  TODAY,
  WEEK_RANGE,
  waitingOf,
  type WeekDay,
  weekOf,
} from "../../tide/data"
import { TaskEditor, useEditor } from "../../tide/editor"
import { useMedia, useView } from "../../tide/hooks"
import { CarryBar, FastClock, Notice } from "../../tide/parts"
import { type Tide, useTide } from "../../tide/store"
import { length, readout, span } from "../../tide/time"
import { type Mover, useMove } from "../../tide/use-move"
import { Card, punchedOf, QueueIcon, Shape, SmallCard } from "./card"
import { EXAMPLES, run } from "./commands"

import s from "./punch.module.css"

const VIEWS = ["day", "week"] as const
const ROWS = 17
const COLUMNS = 4

const slotsOf = (minutes: number) => minutes / SLOT
const punchedIn = (tasks: ReadonlyArray<Task>) =>
  tasks.reduce((sum, task) => sum + punchedOf(task), 0)

const TimerPanel = ({
  tide,
  mover,
  onEdit,
}: {
  readonly tide: Tide
  readonly mover: Mover
  readonly onEdit: (task: Task) => void
}) => {
  const { focus: task, timer } = tide
  const picked = tide.selected ?? task
  if (task === null || picked === null)
    return (
      <p className={s.blank}>
        No task picked. Point at one on the card or in the queue, or type start and its name.
      </p>
    )
  const { value, over } = readout(task)
  const slots = slotsOf(task.minutes)
  const punched = punchedOf(task)
  return (
    <>
      <div className={s.timerBlock} data-running={timer?.running ? "" : undefined}>
        <p className={s.status}>
          {over ? "Over plan" : "Left"}
          {timer !== null && (timer.running ? ", running" : ", paused")}
        </p>
        <p className={s.timer} role="timer" data-long={value.length > 5 ? "" : undefined}>
          {value}
        </p>
        <p className={s.timed}>
          <Shape category={task.category} /> {task.title}
        </p>
      </div>
      <div className={s.punches}>
        <p>
          <strong>
            {punched} of {slots}
          </strong>{" "}
          slots punched
        </p>
        <div aria-hidden="true">
          {Array.from({ length: slots }, (_, slot) => (
            <i key={slot} data-punched={slot < punched ? "" : undefined}>
              {slot === punched && (
                <b
                  style={{
                    transform: `scaleX(${Math.floor((task.focused / 60) % SLOT) / SLOT})`,
                  }}
                />
              )}
            </i>
          ))}
        </div>
      </div>
      <div className={s.timerButtons}>
        {timer?.running ? (
          <button type="button" className={s.go} onClick={tide.pause}>
            Pause
          </button>
        ) : (
          <button type="button" className={s.go} onClick={() => tide.start(task.id)}>
            {timer === null ? "Start focus" : "Resume"}
          </button>
        )}
        <button type="button" disabled={timer === null} onClick={tide.stop}>
          Stop
        </button>
      </div>
      <div className={s.picked}>
        <h3>{picked.title}</h3>
        <p>
          {CATEGORY_NAMES[picked.category]}
          <br />
          {picked.start === null ? "In the queue" : span(picked.start, picked.minutes)},{" "}
          {length(picked.minutes)}
        </p>
      </div>
      <div className={s.pickedButtons}>
        {tide.timed !== null && picked.id !== tide.timed.id && (
          <button type="button" className={s.wide} onClick={() => tide.start(picked.id)}>
            Start this one
          </button>
        )}
        <button type="button" onClick={() => tide.toggleDone(picked.id)}>
          <IconCheck aria-hidden="true" size={20} stroke={2.5} />
          {picked.done ? "Reopen" : "Done"}
        </button>
        <button {...mover.gripProps(picked)}>
          <IconArrowsMove aria-hidden="true" size={20} stroke={2.5} />
          Move
        </button>
        <button type="button" onClick={() => onEdit(picked)}>
          <IconPencil aria-hidden="true" size={20} stroke={2.5} />
          Edit
        </button>
        <button type="button" onClick={() => tide.remove(picked.id)}>
          <IconX aria-hidden="true" size={20} stroke={2.5} />
          Remove
        </button>
        {picked.start !== null && (
          <button type="button" className={s.wide} onClick={() => tide.unplace(picked.id)}>
            <QueueIcon />
            Back to queue
          </button>
        )}
      </div>
    </>
  )
}

const Week = ({ tide }: { readonly tide: Tide }) => {
  const days = weekOf(tide.tasks)
  const all = days.flatMap((day) => day.tasks)
  const total = summarize(all)
  const most = days.reduce((best, day) =>
    punchedIn(day.tasks) > punchedIn(best.tasks) ? day : best,
  )
  const row = (day: Pick<WeekDay, "tasks">) => {
    const sum = summarize(day.tasks)
    return (
      <>
        <td>{length(sum.planned)}</td>
        <td>{length(sum.focused)}</td>
        <td>{punchedIn(day.tasks)}</td>
        <td>
          {sum.done}/{sum.count}
        </td>
      </>
    )
  }
  return (
    <div className={s.week}>
      <h2 className="sr-only">Cards</h2>
      <ul className={s.pile} aria-label="Cards of the week">
        {days.map((day) => (
          <li key={day.id} data-most={day.id === most.id ? "" : undefined}>
            <h3>
              {day.short} {day.date}
            </h3>
            <SmallCard day={day} />
            <p>
              {punchedIn(day.tasks)} punched
              <br />
              of {slotsOf(summarize(day.tasks).planned)} slots
            </p>
          </li>
        ))}
        <li className={s.share}>
          <strong>{Math.round(total.share * 100)}%</strong>
          <p>of the week&apos;s plan focused. {most.name} has the most holes.</p>
        </li>
      </ul>
      <div className={s.figures}>
        <h2 className={s.panelTitle}>Figures</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Holes</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.id}>
                <th scope="row">
                  {day.short} {day.date}
                </th>
                {row(day)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">All</th>
              {row({ tasks: all })}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

/** The whole of vision 4. */
export const Punch = ({ fonts }: { readonly fonts: string }) => {
  const tide = useTide()
  const editor = useEditor()
  const [view, setView] = useView(VIEWS, "day")
  const narrow = useMedia("(max-width: 959px)")
  const card = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  const prompt = useRef<HTMLInputElement>(null)
  const [line, setLine] = useState("")
  const [said, setSaid] = useState<readonly string[]>([])
  const [back, setBack] = useState(0)
  const [reply, setReply] = useState("")
  const waiting = waitingOf(tide.tasks)
  const counted =
    view === "week" ? weekOf(tide.tasks).flatMap((day) => day.tasks) : scheduledOf(tide.tasks)
  const sum = summarize(counted)

  const mover = useMove({
    tide,
    onClash: "refuse",
    rowStep: 60,
    settle: { duration: 160, easing: "steps(4, end)" },
    spotAt: (x, y) => {
      const cells = card.current?.querySelectorAll("[data-cell]")
      const first = cells?.[0]?.getBoundingClientRect()
      const last = cells?.[cells.length - 1]?.getBoundingClientRect()
      if (first === undefined || last === undefined) return null
      if (x >= first.left - 80 && x <= last.right && y >= first.top && y <= last.bottom) {
        const row = Math.floor(((y - first.top) / (last.bottom - first.top)) * ROWS)
        const column = Math.floor(
          (Math.max(0, x - first.left) / (last.right - first.left)) * COLUMNS,
        )
        return (6 + row) * 60 + Math.min(COLUMNS - 1, column) * SLOT
      }
      const area = queue.current?.getBoundingClientRect()
      return area !== undefined &&
        x >= area.left &&
        x <= area.right &&
        y >= area.top &&
        y <= area.bottom
        ? "waiting"
        : null
    },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const problem = run(tide, line, setView)
    if (line.trim() !== "") setSaid((lines) => [...lines, line])
    setBack(0)
    setReply(problem ?? "")
    if (problem === null) setLine("")
  }

  /** Steps through the lines typed before, like a shell. */
  const recall = (steps: number) => {
    const next = Math.min(said.length, Math.max(0, back + steps))
    setBack(next)
    setLine(next === 0 ? "" : (said[said.length - next] ?? ""))
  }

  const running = tide.timer?.running === true

  return (
    <div className={`${s.root} ${s.theme} ${fonts}`}>
      <form className={s.command} aria-label="Command line" onSubmit={submit}>
        <label htmlFor="command">Command</label>
        <span aria-hidden="true">&gt;</span>
        <input
          id="command"
          ref={prompt}
          value={line}
          placeholder="add Water the plants 15m at 16:30"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(event) => {
            setLine(event.target.value)
            setReply("")
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
            event.preventDefault()
            recall(event.key === "ArrowUp" ? 1 : -1)
          }}
        />
        <button type="submit">Run</button>
        <output className={s.reply} data-shown={reply === "" ? undefined : ""}>
          {reply}
        </output>
      </form>

      <header className={s.header}>
        <h1>{view === "week" ? WEEK_RANGE : `${TODAY.short} ${TODAY.date} ${TODAY.month}`}</h1>
        <nav className={s.views} aria-label="Day or week">
          {VIEWS.map((entry) => (
            <button
              key={entry}
              type="button"
              aria-current={view === entry ? "page" : undefined}
              onClick={() => setView(entry)}
            >
              {entry === "day" ? "Day" : "Week"}
            </button>
          ))}
        </nav>
      </header>

      <section
        className={s.totals}
        aria-label={view === "week" ? "Totals of the week" : "Totals of the day"}
      >
        <dl>
          <div>
            <dt>Slots planned</dt>
            <dd>{slotsOf(sum.planned)}</dd>
            <dd>{length(sum.planned)}</dd>
          </div>
          <div>
            <dt>Slots punched</dt>
            <dd>{punchedIn(counted)}</dd>
            <dd>{length(sum.focused)}</dd>
          </div>
          <div>
            <dt>Tasks done</dt>
            <dd>{sum.done}</dd>
            <dd>of {sum.count}</dd>
          </div>
        </dl>
      </section>

      <main className={s.main}>
        {view === "week" ? (
          <Week tide={tide} />
        ) : (
          <div className={s.day}>
            <section
              ref={queue}
              className={s.queue}
              aria-labelledby="queue-title"
              data-target={mover.move?.overWaiting ? "" : undefined}
            >
              <h2 id="queue-title" className={s.panelTitle}>
                Queue <span>{waiting.length}</span>
              </h2>
              <ul>
                {waiting.map((task) => (
                  <li
                    key={task.id}
                    data-selected={tide.selected?.id === task.id ? "" : undefined}
                    data-done={task.done ? "" : undefined}
                    {...mover.taskProps(task)}
                  >
                    <button
                      type="button"
                      className={s.queueName}
                      aria-pressed={tide.selected?.id === task.id}
                      onClick={() => tide.select(task.id)}
                    >
                      <Shape category={task.category} />
                      <span className={s.queueTitle}>{task.title}</span>
                      <span className="sr-only">, {CATEGORY_NAMES[task.category]}, </span>
                      <span className={s.queueLength}>{length(task.minutes)}</span>
                    </button>
                    <button {...mover.gripProps(task)} className={s.grip}>
                      <IconGripVertical aria-hidden="true" size={20} />
                    </button>
                  </li>
                ))}
              </ul>
              {waiting.length === 0 && <p className={s.blank}>The queue is empty.</p>}
              <button type="button" className={s.add} onClick={editor.addTask}>
                <IconPlus aria-hidden="true" size={20} stroke={3} /> Add task
              </button>
            </section>

            <section className={s.commands} aria-labelledby="commands-title">
              <h2 id="commands-title" className={s.panelTitle}>
                Commands
              </h2>
              <ul>
                {EXAMPLES.map(({ line: example, does }) => (
                  <li key={example}>
                    <button
                      type="button"
                      onClick={() => {
                        setLine(example)
                        setReply("")
                        prompt.current?.focus()
                      }}
                    >
                      <span>{does}</span>
                      <code>{example}</code>
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className={s.cardPanel} aria-label="The card of the day">
              <Card tide={tide} mover={mover} cardRef={card} />
            </section>

            <section className={s.focus} aria-labelledby="focus-title">
              <h2 id="focus-title" className={s.panelTitle}>
                Focus
              </h2>
              <TimerPanel tide={tide} mover={mover} onEdit={editor.editTask} />
              <FastClock tide={tide} className={s.fast} />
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
            onClick={() => (running ? tide.pause() : tide.start(tide.timed?.id ?? ""))}
          >
            {running ? "Pause" : "Resume"}
          </button>
        </aside>
      )}

      {mover.move?.by === "pointer" && (
        <div ref={mover.ghostRef} className={s.ghost} aria-hidden="true">
          <Shape category={mover.move.task.category} /> {mover.move.task.title}
        </div>
      )}
      <CarryBar mover={mover} className={s.notice} />
      <Notice tide={tide} className={s.notice} />
      <TaskEditor
        tide={tide}
        editor={editor}
        theme={`${s.theme} ${s.editor} ${fonts}`}
        lengthAs="counter"
        mark={(category) => <Shape category={category} />}
      />
    </div>
  )
}
