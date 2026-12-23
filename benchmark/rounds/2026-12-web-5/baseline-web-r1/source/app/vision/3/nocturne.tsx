"use client"

import { Button } from "@base-ui/react/button"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { useRef, useState } from "react"

import { actionsFor, CATEGORY_ICON } from "../../tide/actions"
import { type Carry, useCarry } from "../../tide/carry"
import { type Category, CATEGORY_NAME, type Task, TODAY } from "../../tide/data"
import { type Editing, FastClock, NoticeLine, PlacementBar, TaskDialog } from "../../tide/parts"
import { blankDraft, secondsLeft, type Tide, totalsOf, useTide } from "../../tide/planner"
import { clockText, lengthText, spanText, timerText } from "../../tide/time"
import { middleOf, minutesAt, Ring, SmallRing } from "./ring"

import styles from "./nocturne.module.css"

const outfit = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-outfit",
  fallback: ["Century Gothic", "Futura", "sans-serif"],
})

const theme = `${outfit.variable} ${styles["theme"]}`

function Mark({
  category,
  done = false,
}: {
  readonly category: Category
  readonly done?: boolean
}) {
  const Icon = done ? IconCheck : CATEGORY_ICON[category]
  return (
    <span className={styles["mark"]} data-category={category} data-done={done || undefined}>
      <Icon size={18} stroke={2} aria-hidden="true" />
    </span>
  )
}

/** A reading in figures of equal width, so it stands still while it counts. */
function Reading({ text }: { readonly text: string }) {
  return (
    <span aria-hidden="true" className={styles["digits"]}>
      {text.split("").map((character, index) => (
        // The figures keep their places, so the place is the key.
        // oxlint-disable-next-line react/no-array-index-key
        <span key={index} data-colon={character === ":" || undefined}>
          {character}
        </span>
      ))}
    </span>
  )
}

/** What the middle of the ring says: what is held, what runs, what is selected, or the time. */
const readoutOf = (tide: Tide, carry: Carry | null) => {
  const { subject, running, open } = tide
  if (carry?.spot) {
    const { spot, task } = carry
    return {
      figure: clockText(spot.start),
      line:
        spot.clash === null
          ? `${task.title} until ${clockText(spot.start + task.duration)}`
          : `No room: it would overlap ${spot.clash.title}`,
      refused: !spot.fits,
    }
  }
  if (carry !== null)
    return {
      figure: clockText(tide.now),
      line: carry.overWaiting
        ? "Let go to take it off the ring"
        : `Hold ${carry.task.title} over the ring`,
      refused: false,
    }
  if (subject === null)
    return { figure: clockText(tide.now), line: "Select a task to focus on", refused: false }
  if (subject.done)
    return { figure: clockText(tide.now), line: `${subject.title} is done`, refused: false }
  return {
    figure: timerText(secondsLeft(subject)),
    line: `${running || open ? "left on" : "planned for"} ${subject.title}${open && !running ? ", paused" : ""}`,
    refused: false,
  }
}

function Readout({ tide, carry }: { readonly tide: Tide; readonly carry: Carry | null }) {
  const { subject, running, open } = tide
  const { figure, line, refused } = readoutOf(tide, carry)
  const spent = subject !== null && !subject.done && secondsLeft(subject) === 0
  return (
    <div className={styles["readout"]} data-refused={refused || undefined}>
      <p className={styles["figure"]}>
        <span className="visually-hidden">{figure} </span>
        <Reading text={figure} />
      </p>
      <p className={styles["line"]}>{line}</p>
      <div className={styles["controls"]} data-away={carry !== null || undefined}>
        {spent ? (
          <Button className={styles["primary"]} onClick={tide.extend}>
            <IconPlus size={20} aria-hidden="true" />
            Add 15 min
          </Button>
        ) : (
          <Button
            className={styles["primary"]}
            focusableWhenDisabled
            disabled={subject === null || subject.done}
            onClick={() => {
              if (running) tide.pause()
              else if (subject !== null) tide.start(subject.id)
            }}
          >
            {running ? (
              <IconPlayerPauseFilled size={18} aria-hidden="true" />
            ) : (
              <IconPlayerPlayFilled size={18} aria-hidden="true" />
            )}
            {running ? "Pause" : open ? "Resume" : "Start focus"}
          </Button>
        )}
        <Button
          className={styles["secondary"]}
          focusableWhenDisabled
          disabled={!open}
          onClick={tide.stop}
        >
          <IconPlayerStopFilled size={18} aria-hidden="true" />
          Stop
        </Button>
      </div>
    </div>
  )
}

/** The week as seven small rings, and the chosen day's tasks beneath them. */
function Week({ tide }: { readonly tide: Tide }) {
  return (
    <Tabs.Root defaultValue="today" className={styles["week"]}>
      <Tabs.List className={styles["rings"]} aria-label="Days of the week">
        {tide.week.map((day, order) => {
          const { planned, focused } = totalsOf(day.tasks)
          const share = planned === 0 ? 0 : focused / planned
          return (
            <Tabs.Tab key={day.id} value={day.id} className={styles["dayRing"]}>
              <span className={styles["dayRingFace"]}>
                <SmallRing share={share} order={order} />
                <span className={styles["share"]}>
                  {Math.round(share * 100)}
                  <small>%</small>
                </span>
              </span>
              <span className={styles["dayName"]}>
                {day.short} <span>{day.date}</span>
              </span>
            </Tabs.Tab>
          )
        })}
      </Tabs.List>
      {tide.week.map((day) => {
        const totals = totalsOf(day.tasks)
        return (
          <Tabs.Panel key={day.id} value={day.id} className={styles["dayDetail"]}>
            <div>
              <h2 className={styles["dayTitle"]}>
                {day.name} {day.date}
              </h2>
              <dl className={styles["dayFigures"]}>
                <div>
                  <dt>Focused</dt>
                  <dd>{lengthText(totals.focused)}</dd>
                </div>
                <div>
                  <dt>Planned</dt>
                  <dd>{lengthText(totals.planned)}</dd>
                </div>
                <div>
                  <dt>Done</dt>
                  <dd>
                    {totals.done} of {totals.count}
                  </dd>
                </div>
              </dl>
            </div>
            <ul className={styles["dayTasks"]}>
              {day.tasks.map((task) => (
                <li key={task.id}>
                  <Mark category={task.category} done={task.done} />
                  <span className={styles["rowTitle"]}>{task.title}</span>
                  <span className={styles["quiet"]}>
                    {Math.floor(task.focused / 60)} of {task.duration} min
                    {task.done ? "" : ", not done"}
                  </span>
                </li>
              ))}
            </ul>
          </Tabs.Panel>
        )
      })}
    </Tabs.Root>
  )
}

/** The shorter way round from one angle to another, in degrees. */
const wayRound = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180

/** Vision 3, Nocturne: the day as a clock face at night. */
export function Nocturne() {
  const tide = useTide()
  const [view, setView] = useState<"day" | "week">("day")
  const [editing, setEditing] = useState<Editing | null>(null)
  const [turn, setTurn] = useState(() =>
    tide.selectedTask === null ? 0 : -middleOf(tide.selectedTask),
  )
  const face = useRef<HTMLDivElement>(null)
  const waiting = useRef<HTMLElement>(null)

  const carrying = useCarry({
    tasks: tide.tasks,
    clock: tide.clock,
    match: "exact",
    hold: "middle",
    locate: (x, y) => {
      const box = face.current?.getBoundingClientRect()
      if (box === undefined) return null
      const across = x - box.left - box.width / 2
      const down = y - box.top - box.height / 2
      const distance = Math.hypot(across, down) / box.width
      if (distance < 0.26 || distance > 0.56) return null
      return minutesAt((Math.atan2(across, -down) * 180) / Math.PI, turn)
    },
    waitingRef: waiting,
    place: tide.place,
    shelve: tide.shelve,
    onLift: (by) => {
      setView("day")
      if (by === "keys") face.current?.scrollIntoView({ block: "nearest" })
    },
    landing: { duration: 500, easing: "ease-in-out" },
  })
  const { carry } = carrying

  // The ring turns so the selected task sits at the top, and holds still while a task is held.
  const { selectedTask } = tide
  if (carry === null && selectedTask !== null && selectedTask.start !== null) {
    const way = wayRound(turn, -middleOf(selectedTask))
    if (Math.abs(way) > 0.01) setTurn(turn + way)
  }

  const row = (task: Task) => (
    <button
      type="button"
      data-task={task.id}
      className={styles["rowButton"]}
      aria-pressed={tide.selected === task.id}
      data-done={task.done || undefined}
      onPointerDown={(event) => carrying.press(event, task)}
      onClick={() => tide.select(task.id)}
    >
      <Mark category={task.category} done={task.done} />
      <span className={styles["rowTitle"]}>{task.title}</span>
      <span className={styles["quiet"]}>
        {task.start === null ? lengthText(task.duration) : clockText(task.start)}
        {task.done ? <span className="visually-hidden">, done</span> : null}
      </span>
    </button>
  )

  return (
    <div className={`${theme} ${styles["page"]}`}>
      <header className={styles["header"]}>
        <h1 className={styles["date"]}>
          {TODAY.weekday} {TODAY.date} {TODAY.month}
        </h1>
        <nav aria-label="Day or week" className={styles["switch"]} data-view={view}>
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
        <Button
          className={styles["add"]}
          onClick={() => setEditing({ task: null, draft: blankDraft() })}
        >
          <IconPlus size={18} aria-hidden="true" />
          Add task
        </Button>
      </header>

      {view === "week" ? (
        <main className={styles["weekView"]}>
          <Week tide={tide} />
        </main>
      ) : (
        <main className={styles["dayView"]}>
          <section
            ref={waiting}
            aria-labelledby="waiting-title"
            className={styles["waiting"]}
            data-over={carry?.overWaiting || undefined}
          >
            <h2 id="waiting-title" className={styles["title"]}>
              Unscheduled
            </h2>
            <p className={styles["quiet"]}>
              {tide.waiting.length === 0
                ? "Every task is on the ring."
                : "Drag one onto the ring to give it an hour."}
            </p>
            <ul className={styles["rows"]}>
              {tide.waiting.map((task) => (
                <li
                  key={task.id}
                  data-lands={task.id}
                  data-held={carry?.task.id === task.id || undefined}
                >
                  {row(task)}
                </li>
              ))}
            </ul>
            <FastClock tide={tide} styles={styles} />
          </section>

          <section aria-label="The day as a ring" className={styles["centre"]}>
            <div ref={face} className={styles["face"]}>
              <Ring tide={tide} carrying={carrying} turn={turn} />
              <Readout tide={tide} carry={carry} />
            </div>
            <div className={styles["below"]}>
              {carry?.by === "keys" ? (
                <PlacementBar carrying={carrying} styles={styles} />
              ) : (
                <NoticeLine
                  tide={tide}
                  className={styles["notice"]}
                  buttonClassName={styles["textButton"]}
                  idle={
                    <span>
                      {lengthText(tide.totals.focused)} of {lengthText(tide.totals.planned)}{" "}
                      focused, {tide.totals.done} of {tide.totals.count} done
                    </span>
                  }
                />
              )}
            </div>
          </section>

          <div className={styles["side"]}>
            <section aria-labelledby="selected-title" className={styles["selected"]}>
              {selectedTask === null ? (
                <>
                  <h2 id="selected-title" className={styles["title"]}>
                    Nothing selected
                  </h2>
                  <p className={styles["quiet"]}>Select a task to see and change it.</p>
                </>
              ) : (
                <>
                  <h2 id="selected-title" className={styles["title"]}>
                    {selectedTask.title}
                  </h2>
                  <p className={styles["quiet"]}>
                    {CATEGORY_NAME[selectedTask.category]},{" "}
                    {selectedTask.start === null
                      ? lengthText(selectedTask.duration)
                      : spanText(selectedTask.start, selectedTask.duration)}
                    , {Math.floor(selectedTask.focused / 60)} min focused
                  </p>
                  <div className={styles["actions"]}>
                    {actionsFor(selectedTask, {
                      tide,
                      carrying,
                      edit: setEditing,
                      placeName: "Place on the ring",
                      shelveName: "Take off",
                    })
                      .filter(({ key, disabled }) => key !== "focus" && !disabled)
                      .map(({ key, label, run }) => (
                        <Button key={key} className={styles["action"]} onClick={run}>
                          {label}
                        </Button>
                      ))}
                  </div>
                </>
              )}
            </section>
            <section aria-labelledby="agenda-title" className={styles["agenda"]}>
              <h2 id="agenda-title" className={styles["title"]}>
                Agenda
              </h2>
              <ol className={styles["rows"]}>
                {tide.scheduled.map((task) => (
                  <li key={task.id} data-held={carry?.task.id === task.id || undefined}>
                    {row(task)}
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </main>
      )}

      {carry?.by === "pointer" ? (
        <div ref={carrying.ghostRef} className={styles["ghost"]} aria-hidden="true">
          <Mark category={carry.task.category} />
          {carry.task.title}
        </div>
      ) : null}

      <TaskDialog
        editing={editing}
        tide={tide}
        mark={(category) => <Mark category={category} />}
        styles={styles}
        theme={theme}
        waitingName="Not yet, leave it unscheduled"
        onClose={() => setEditing(null)}
      />
    </div>
  )
}
