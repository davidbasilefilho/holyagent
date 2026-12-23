"use client"

import { Button } from "@base-ui/react/button"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import Link from "next/link"
import { type KeyboardEvent, type SyntheticEvent, useEffect, useRef, useState } from "react"

import { EXAMPLE_REVIEW } from "../../tide/example"
import { FastClock } from "../../tide/fast-clock"
import {
  categoryName,
  compactLength,
  DAY_LENGTH,
  DAY_START,
  dayTotals,
  isScheduled,
  remainingSeconds,
  SLOT,
  spanText,
  type Task,
  timerText,
  waitingTasks,
} from "../../tide/model"
import { Notices } from "../../tide/notices"
import { Placement } from "../../tide/placement"
import { type Editing, TaskDialog } from "../../tide/task-dialog"
import { useRevealSelected } from "../../tide/use-reveal-selected"
import { useTaskDrag } from "../../tide/use-task-drag"
import { type Tide, useTide } from "../../tide/use-tide"
import { useToday } from "../../tide/use-today"
import { Card } from "./card"
import { COMMANDS, runCommand, type View } from "./commands"
import { Shape } from "./shape"
import { WeekCards } from "./week-cards"

import styles from "./punch.module.css"

const LABEL_ROW = 26

/** The pointer holds the dragged label by its corner, over the slot it would start in. */
const hold = () => ({ x: 14, y: 14 })

const slotsOf = (task: Task) => {
  const planned = task.minutes / SLOT
  const reached = Math.floor(task.focused / 60) / SLOT
  return { planned, punched: Math.floor(reached), part: reached % 1 }
}

const TimeClock = ({ tide }: { readonly tide: Tide }) => {
  const { focusTask: task, timer } = tide
  if (task === undefined)
    return (
      <section className={styles.timer} aria-label="Timer">
        <p className={styles.plain}>No task left to punch in on.</p>
      </section>
    )
  const status = timer?.taskId === task.id ? timer.status : null
  const { planned, punched, part } = slotsOf(task)
  const [minutes = "00", seconds = "00"] = timerText(remainingSeconds(task)).split(":")
  return (
    <section
      className={styles.timer}
      aria-label="Timer"
      data-running={status === "running" || undefined}
    >
      <p className={styles.numerals} role="timer" aria-label={`Time left for ${task.title}`}>
        <span data-long={minutes.length > 2 || undefined}>{minutes}</span>
        <span className={styles.seconds}>:{seconds}</span>
      </p>
      <p className={styles.timerTask}>
        <span className={styles.runNumber}>{task.id}</span>
        {task.title}
      </p>
      <p className={styles.timerSlots}>
        {punched} of {planned} slots punched
      </p>
      <div className={styles.tape} aria-hidden="true">
        {Array.from({ length: planned }, (_, index) => (
          <span key={index} data-punched={index < punched || undefined}>
            <span
              style={{ height: `${(index < punched ? 1 : index === punched ? part : 0) * 100}%` }}
            />
          </span>
        ))}
      </div>
      <div className={styles.timerControls}>
        {status === "running" ? (
          <Button className={styles.primary} onClick={tide.pause}>
            Pause
          </Button>
        ) : status === "finished" ? (
          <Button className={styles.primary} onClick={tide.extend}>
            Add 15 min
          </Button>
        ) : (
          <Button
            className={styles.primary}
            onClick={() => tide.start(task.id)}
            disabled={task.done}
            focusableWhenDisabled
          >
            {status === "paused" ? "Resume" : task.done ? "Done" : "Start"}
          </Button>
        )}
        <Button className={styles.key} onClick={tide.stop} disabled={status === null}>
          Stop
        </Button>
      </div>
    </section>
  )
}

/** Vision 4: the day as a punch card, driven by pointer or by typed commands. */
export const Punch = ({ builtOn }: { readonly builtOn: string }) => {
  const tide = useTide("strict")
  const { today, lastWeek, lastWeekSpan } = useToday(builtOn)
  const [view, setView] = useState<View>("day")
  const [editing, setEditing] = useState<Editing | null>(null)
  const [command, setCommand] = useState("")
  const [history, setHistory] = useState<ReadonlyArray<string>>([])
  const [recall, setRecall] = useState(0)
  const matrix = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  useRevealSelected(tide.selectedId)
  const line = useRef<HTMLInputElement>(null)

  const { drag, previewRef, begin } = useTaskDrag({
    tide,
    hold,
    settle: { duration: 140, easing: "steps(3, end)" },
    locate: ({ x, y }) => {
      const box = queue.current?.getBoundingClientRect()
      if (box && x > box.left && x < box.right && y > box.top && y < box.bottom) return "waiting"
      const card = matrix.current
      const slot = card?.querySelector("[data-slot]")?.getBoundingClientRect()
      const area = card?.getBoundingClientRect()
      if (!area || !slot || x < area.left || x > area.right) return null
      if (y < area.top - 12 || y > area.bottom + 12) return null
      const height = (area.height - LABEL_ROW) / (DAY_LENGTH / 60)
      const row = Math.max(0, Math.min(16, Math.floor((y - area.top - LABEL_ROW) / height)))
      const column = Math.max(0, Math.min(3, Math.floor((x - slot.left) / slot.width)))
      return DAY_START + row * 60 + column * SLOT
    },
  })

  // A slash anywhere on the page goes to the command line, as in other tools with one.
  useEffect(() => {
    const press = (event: globalThis.KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLElement && event.target.closest("input, [role=dialog]")
      if (event.key !== "/" || typing !== null) return
      event.preventDefault()
      line.current?.focus()
    }
    window.addEventListener("keydown", press)
    return () => window.removeEventListener("keydown", press)
  }, [])

  const run = (event: SyntheticEvent) => {
    event.preventDefault()
    if (command.trim() === "") return
    runCommand(
      { tide, setView, edit: (task) => setEditing({ mode: "edit", id: task.id }) },
      command,
    )
    setHistory([command, ...history])
    setRecall(0)
    setCommand("")
  }
  const browse = (event: KeyboardEvent) => {
    const step = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const next = Math.max(0, Math.min(history.length, recall + step))
    setRecall(next)
    setCommand(history[next - 1] ?? "")
  }
  const fill = (phrase: string) => {
    setCommand(phrase)
    line.current?.focus()
  }

  const totals = view === "week" ? EXAMPLE_REVIEW : dayTotals(tide.tasks)
  const waiting = waitingTasks(tide.tasks)
  const { selected, placing, timed } = tide

  return (
    <div className={`${styles.theme} ${styles.page}`} data-view={view}>
      <header className={styles.top}>
        <form className={styles.line} onSubmit={run}>
          <label htmlFor="punch-line" className={styles.prompt}>
            Command
          </label>
          <input
            ref={line}
            id="punch-line"
            className={styles.command}
            value={command}
            placeholder="add Call Ana 30m at 18:00"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="go"
            onChange={(event) => setCommand(event.target.value)}
            onKeyDown={browse}
          />
          <button type="submit" className={styles.run_}>
            Run
          </button>
        </form>
        <div className={styles.reply}>
          <Notices tide={tide} styles={styles} />
        </div>
        <ToggleGroup
          className={styles.views}
          aria-label="View"
          value={[view]}
          onValueChange={([next]) => {
            if (next === "day" || next === "week") setView(next)
          }}
        >
          <Toggle value="day" className={styles.view}>
            Day
          </Toggle>
          <Toggle value="week" className={styles.view}>
            Week
          </Toggle>
        </ToggleGroup>
        {timed === undefined ? null : (
          <section
            className={styles.live}
            aria-label="Focus in progress"
            data-running={tide.running || undefined}
          >
            <span className={styles.liveTime}>{timerText(remainingSeconds(timed))}</span>
            <span className={styles.liveTitle}>{timed.title}</span>
            <Button
              className={styles.key}
              onClick={() => (tide.running ? tide.pause() : tide.start(timed.id))}
            >
              {tide.running ? "Pause" : "Resume"}
            </Button>
          </section>
        )}
      </header>

      <section className={styles.banner} aria-label="Date and totals">
        <div className={styles.dateCell}>
          <h1 className={styles.date}>
            {view === "day" ? (
              <>
                {today.weekday.slice(0, 3)} {today.day}
                <span> {today.month.slice(0, 3)}</span>
              </>
            ) : (
              "Last week"
            )}
          </h1>
        </div>
        <dl className={styles.totals}>
          <div>
            <dt>Planned</dt>
            <dd>{compactLength(totals.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{compactLength(totals.focused)}</dd>
          </div>
          {view === "week" && timed !== undefined ? (
            <div data-live={tide.running || undefined}>
              <dt>Left now</dt>
              <dd>{timerText(remainingSeconds(timed))}</dd>
            </div>
          ) : (
            <div>
              <dt>Done</dt>
              <dd>
                {totals.done}/{totals.count}
              </dd>
            </div>
          )}
        </dl>
      </section>

      {view === "week" ? (
        <main className={styles.weekBoard}>
          <WeekCards dates={lastWeek} span={lastWeekSpan} />
        </main>
      ) : (
        <main className={styles.board}>
          <div className={styles.left}>
            <section
              ref={queue}
              className={styles.queue}
              aria-labelledby="punch-queue"
              data-target={drag?.target?.kind === "waiting" || undefined}
            >
              <div className={styles.panelHead}>
                <h2 id="punch-queue" className={styles.panelTitle}>
                  Queue
                </h2>
                <Button className={styles.key} onClick={() => setEditing({ mode: "add" })}>
                  Add task
                </Button>
              </div>
              {waiting.length === 0 ? (
                <p className={styles.plain}>The queue is empty. Every task is on the card.</p>
              ) : (
                <ul>
                  {waiting.map((task) => (
                    <li key={task.id} data-lifted={drag?.task.id === task.id || undefined}>
                      <button
                        type="button"
                        className={styles.queued}
                        data-task-block={task.id}
                        data-done={task.done || undefined}
                        aria-pressed={tide.selectedId === task.id}
                        onPointerDown={(event) => begin(event, task)}
                        onClick={() => tide.select(tide.selectedId === task.id ? null : task.id)}
                      >
                        <span className={styles.runNumber}>{task.id}</span>
                        <Shape category={task.category} />
                        <span className={styles.queuedTitle}>{task.title}</span>
                        <span className={styles.queuedTime}>{task.minutes} min</span>
                        <span className="visually-hidden">
                          {categoryName(task.category)}
                          {task.done ? ", done" : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className={styles.commands} aria-labelledby="punch-commands">
              <h2 id="punch-commands" className={styles.panelTitle}>
                Commands
              </h2>
              <ul>
                {COMMANDS.map(({ phrase, does }) => (
                  <li key={phrase}>
                    <button type="button" onClick={() => fill(phrase)}>
                      <code>{phrase}</code>
                      <span>{does}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className={styles.plain}>
                Press <kbd>/</kbd> to type one.
              </p>
            </section>
          </div>

          <section className={styles.card} aria-label="Card of the day">
            <Card tide={tide} drag={drag} begin={begin} matrix={matrix} />
          </section>

          <div className={styles.right}>
            <TimeClock tide={tide} />
            <section
              className={styles.selected}
              aria-labelledby="punch-selected"
              data-active={selected !== undefined || undefined}
            >
              <h2 id="punch-selected" className={styles.selectedTitle}>
                {selected?.title ?? "No task selected"}
              </h2>
              {selected === undefined ? (
                <p className={styles.plain}>
                  Select a task, then press a free slot to punch it in. Dragging works too.
                </p>
              ) : placing !== null ? (
                <Placement tide={tide} styles={styles} />
              ) : (
                <>
                  <p className={styles.selectedMeta}>
                    <Shape category={selected.category} /> {categoryName(selected.category)},{" "}
                    {selected.start === null
                      ? `${selected.minutes} min, in the queue`
                      : spanText(selected.start, selected.minutes)}
                  </p>
                  <div className={styles.keys}>
                    <Button className={styles.key} onClick={() => tide.toggleDone(selected.id)}>
                      {selected.done ? "Reopen" : "Done"}
                    </Button>
                    <Button className={styles.key} onClick={() => tide.placeBegin(selected.id)}>
                      {isScheduled(selected) ? "Move" : "Place"}
                    </Button>
                    <Button
                      className={styles.key}
                      onClick={() => setEditing({ mode: "edit", id: selected.id })}
                    >
                      Edit
                    </Button>
                    {isScheduled(selected) ? (
                      <Button className={styles.key} onClick={() => tide.unschedule(selected.id)}>
                        To queue
                      </Button>
                    ) : null}
                    {selected.done || tide.timer?.taskId === selected.id ? null : (
                      <Button className={styles.key} onClick={() => tide.start(selected.id)}>
                        Punch in
                      </Button>
                    )}
                    <Button className={styles.key} onClick={() => tide.remove(selected.id)}>
                      Remove
                    </Button>
                  </div>
                </>
              )}
            </section>
          </div>
        </main>
      )}

      <footer className={styles.foot}>
        <Link href="/" prefetch={false}>
          Tide
        </Link>
        <FastClock tide={tide} styles={styles} />
      </footer>

      {drag === null ? null : (
        <div ref={previewRef} className={styles.preview} aria-hidden="true">
          <Shape category={drag.task.category} />
          {drag.task.title}
        </div>
      )}

      <TaskDialog
        tide={tide}
        editing={editing}
        onClose={() => setEditing(null)}
        styles={styles}
        theme={styles["theme"] ?? ""}
        waitingLabel="In the queue"
        marker={(category) => <Shape category={category} size={14} />}
      />
    </div>
  )
}
