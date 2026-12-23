"use client"

import { Button } from "@base-ui/react/button"
import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCheck,
  IconPencil,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

import { categoryName, DAY_START, HOURS, STEP } from "../../tide/data"
import { FocusButtons, SpeedButton } from "../../tide/focus-buttons"
import { Placer } from "../../tide/placer"
import { clock, countdown, length, monthYear, remaining, span, weekdayShort } from "../../tide/plan"
import { TaskDialog, useEditor } from "../../tide/task-dialog"
import { usePlanner } from "../../tide/use-planner"
import { type Notice, totalsOf, useTide, useToday, useView, useWeek } from "../../tide/use-tide"
import { Card, Holes, punched, slotAt } from "./card"
import { CommandLine } from "./command-line"
import { COMMANDS, read } from "./commands"
import { fonts } from "./fonts"
import { Shape } from "./shape"
import { Week } from "./week"

import s from "./vision.module.css"

const skin = `${fonts} ${s.skin}`

const locate = (x: number, y: number) => {
  const slot = slotAt(x, y)
  if (slot !== null) return slot
  const box = document.querySelector("[data-queue]")?.getBoundingClientRect()
  return box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
    ? "waiting"
    : null
}

const LISTED = COMMANDS.filter(({ verb }) => verb !== "week" && verb !== "day" && verb !== "queue")

/** Vision 4, Punch: the day as a punch card, driven by pointing or by typing. */
export const Vision = ({ builtOn }: { readonly builtOn: string }) => {
  const [status, setStatus] = useState<Notice>({ text: "Ready. Press / to type a command." })
  const tide = useTide(setStatus)
  const today = useToday(builtOn)
  const week = useWeek(tide, today)
  const [view, setView] = useView(["day", "week"])
  const [line, setLine] = useState("")
  const input = useRef<HTMLInputElement | null>(null)
  const editor = useEditor()
  const planner = usePlanner(tide, {
    locate,
    reach: 30,
    settle: { duration: 160, easing: "steps(3, end)" },
    scroller: "[data-scroller]",
  })
  const frame = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const card = frame.current
    if (card === null) return
    // On a phone the card opens an hour before the present; on a wide page all of it shows.
    const row = card.scrollHeight / (HOURS.length + 1)
    card.scrollTop = row * ((tide.now - DAY_START) / 60 - 1)
    // oxlint-disable-next-line react/exhaustive-deps
  }, [view])
  const { current, selected, timer } = tide
  const { preview } = planner
  const detail = selected ?? current
  const totals = view === "week" ? totalsOf(week) : tide.today

  useEffect(() => {
    const focusLine = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey) return
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea")) return
      event.preventDefault()
      input.current?.focus()
    }
    window.addEventListener("keydown", focusLine)
    return () => window.removeEventListener("keydown", focusLine)
  }, [])

  const run = () => {
    const order = read(line, tide.tasks)
    if (order.kind === "wrong") {
      setStatus({ text: `${order.why}.` })
      return
    }
    setLine("")
    if (order.kind === "add") {
      const { start, ...rest } = order.draft
      tide.add({ ...rest, start })
    } else if (order.kind === "move") tide.schedule(order.id, order.start)
    else if (order.kind === "task") {
      if (order.verb === "start") tide.start(order.id)
      else if (order.verb === "remove") tide.remove(order.id)
      else if (order.verb === "queue") tide.unschedule(order.id)
      else tide.toggleDone(order.id)
    } else if (order.verb === "week" || order.verb === "day") {
      setView(order.verb)
      setStatus({ text: `Showing the ${order.verb}.` })
    } else if (order.verb === "start") {
      if (timer !== null) tide.resume()
      else if (current !== undefined) tide.start(current.id)
      else setStatus({ text: "Nothing is left to start." })
    } else if (timer === null) setStatus({ text: "No timer is running." })
    else if (order.verb === "pause") {
      tide.pause()
      setStatus({ text: "Paused." })
    } else tide.stop()
  }

  return (
    <div className={`${s.root} ${skin}`} data-view={view}>
      <header className={s.top}>
        <p className={s.brand}>Tide</p>
        <CommandLine
          line={line}
          setLine={setLine}
          run={run}
          tasks={tide.tasks}
          inputRef={input}
          skin={skin}
        />
        <nav className={s.nav} aria-label="Views">
          <a href="#day" aria-current={view === "day" ? "page" : undefined}>
            Day
          </a>
          <a href="#week" aria-current={view === "week" ? "page" : undefined}>
            Week
          </a>
        </nav>
        <div className={s.status}>
          <output data-status>{status.text}</output>
          {status.undo !== undefined && (
            <Button
              onClick={() => {
                status.undo?.()
                setStatus({ text: "Undone." })
                input.current?.focus()
              }}
            >
              Undo
            </Button>
          )}
        </div>
      </header>

      <section className={s.banner} aria-label="The date and the totals">
        <h1>
          {weekdayShort(today)} {today.getDate()} <span>{monthYear(today).slice(0, 3)}</span>
        </h1>
        <dl>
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
              {totals.done}/{totals.total}
            </dd>
          </div>
        </dl>
      </section>

      {view === "week" ? (
        <main className={s.weekMain}>
          <Week week={week} totals={totalsOf(week)} />
        </main>
      ) : (
        <main className={s.main}>
          <section
            className={s.queue}
            data-queue
            data-over={planner.overWaiting || undefined}
            aria-labelledby="queue-title"
          >
            <div className={s.head}>
              <h2 id="queue-title">
                Queue <span>{tide.waiting.length}</span>
              </h2>
              <Button className={s.head2} data-focus-fallback onClick={editor.add}>
                <IconPlus aria-hidden="true" size={18} stroke={3} />
                Add
              </Button>
            </div>
            {tide.waiting.length === 0 ? (
              <p className={s.empty}>
                The queue is empty. Type “add” and a task, or drag one here.
              </p>
            ) : (
              <ul>
                {tide.waiting.map((task) => (
                  <li
                    key={task.id}
                    data-flip={task.id}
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
                      <Shape category={task.category} />
                      <span className="sr-only">{categoryName(task.category)}</span>
                      <span className={s.ticket}>{task.title}</span>
                      <span className={s.count}>
                        {task.minutes}m<span className="sr-only">{task.done && ", done"}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={s.manual} aria-labelledby="commands-title">
            <div className={s.head}>
              <h2 id="commands-title">Commands</h2>
            </div>
            <ul>
              {LISTED.map(({ verb, rest }) => (
                <li key={verb}>
                  <button
                    type="button"
                    onClick={() => {
                      setLine(rest === "" ? verb : `${verb} `)
                      input.current?.focus()
                    }}
                  >
                    <b>{verb}</b> {rest}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className={s.day} aria-label="The day’s card" data-scroller ref={frame}>
            <Card tide={tide} planner={planner} />
          </section>

          <div className={s.side}>
            <section
              className={s.timer}
              data-running={timer?.running || undefined}
              aria-labelledby="timer-title"
            >
              <div className={s.head}>
                <h2 id="timer-title">
                  {timer === null ? "Timer" : timer.running ? "Running" : "Paused"}
                </h2>
                <SpeedButton tide={tide} className={s.head2 ?? ""} />
              </div>
              {current === undefined ? (
                <p className={s.empty}>All done. Add a task to go on.</p>
              ) : (
                <>
                  <p
                    className={s.digits}
                    role="timer"
                    aria-label="Time left"
                    data-long={remaining(current) >= 6000 || undefined}
                  >
                    {countdown(remaining(current))}
                  </p>
                  <p className={s.running}>{current.title}</p>
                  <div className={s.strip}>
                    <Holes
                      count={current.minutes / STEP}
                      done={punched(current.focused)}
                      live={timer !== null}
                    />
                    <p>
                      {punched(current.focused)} of {current.minutes / STEP} slots punched
                    </p>
                  </div>
                  <div className={s.controls}>
                    <FocusButtons
                      tide={tide}
                      task={current}
                      main={s.start ?? ""}
                      stop={s.plain ?? ""}
                    />
                  </div>
                </>
              )}
            </section>
            {detail !== undefined && (
              <section className={s.detail} aria-label="Selected task">
                <h2>{detail.title}</h2>
                <p>
                  <Shape category={detail.category} /> {categoryName(detail.category)},{" "}
                  {detail.start === null
                    ? `${detail.minutes}m, in the queue`
                    : span(detail.start, detail.minutes)}
                </p>
                <div className={s.actions}>
                  {detail.id !== current?.id && (
                    <Button className={s.swap} onClick={() => tide.start(detail.id)}>
                      Start this instead
                    </Button>
                  )}
                  <Button onClick={() => tide.toggleDone(detail.id)}>
                    <IconCheck aria-hidden="true" size={18} stroke={2.5} />
                    {detail.done ? "Reopen" : "Done"}
                  </Button>
                  <Button onClick={() => planner.place(detail.id)}>
                    <IconArrowsMove aria-hidden="true" size={18} stroke={2.5} />
                    {detail.start === null ? "Punch in" : "Move"}
                  </Button>
                  {detail.start !== null && (
                    <Button
                      onClick={() => planner.travel(detail.id, () => tide.unschedule(detail.id))}
                    >
                      <IconArrowBackUp aria-hidden="true" size={18} stroke={2.5} />
                      Queue
                    </Button>
                  )}
                  <Button onClick={() => editor.edit(detail)}>
                    <IconPencil aria-hidden="true" size={18} stroke={2.5} />
                    Edit
                  </Button>
                  <Button onClick={() => tide.remove(detail.id)}>
                    <IconTrash aria-hidden="true" size={18} stroke={2.5} />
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
          <div>
            <Shape category={planner.dragged.category} />
            {planner.dragged.title}
            <span className={s.count}>
              {preview !== null && preview.blocker === undefined
                ? clock(preview.start)
                : `${planner.dragged.minutes}m`}
            </span>
          </div>
        </div>
      )}
      <Placer planner={planner} skin={skin} vertical={false} />
      <TaskDialog
        tide={tide}
        editor={editor}
        skin={skin}
        mark={(category) => <Shape category={category} />}
      />
    </div>
  )
}
