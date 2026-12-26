"use client"

import { Tabs } from "@base-ui/react/tabs"
import {
  IconArrowBackUp,
  IconCheck,
  IconClockPlay,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRotateClockwise,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, useRef, useState } from "react"

import { useReview, useToday } from "../../lib/calendar"
import { CATEGORY_NAMES, type Task } from "../../lib/data"
import { clock, clockOfSeconds, countdown, length, span } from "../../lib/format"
import { usePlacement } from "../../lib/placement"
import { remainingOf, tickMs, usePlanner } from "../../lib/planner"
import { CATEGORY_ICONS } from "../../ui/categories"
import { Digits } from "../../ui/digits"
import { NoticeBar } from "../../ui/notice"
import { PaceSwitch } from "../../ui/pace-switch"
import { PlacingBar } from "../../ui/placing-bar"
import { CLOSED, type Editor, TaskDialog } from "../../ui/task-dialog"
import { angleOf, Dial, minuteAt } from "./dial"
import { Week } from "./week"

import styles from "./nocturne.module.css"

/** The minute a task is centred on, which the ring turns to the top. */
const middleOf = (task: Task | undefined) =>
  task === undefined || task.start === null ? null : task.start + task.duration / 2

/** The turn nearest to `turn` that brings `middle` to the top. */
const turnTo = (turn: number, middle: number) => {
  const wanted = -angleOf(middle)
  return turn + ((((wanted - turn + 180) % 360) + 360) % 360) - 180
}

/** Vision 3: the day as a ring at night, a hand that sweeps it and one large readout. */
export function Nocturne({ fonts }: { readonly fonts: string }) {
  const planner = usePlanner()
  const review = useReview(planner.tasks)
  const today = useToday()
  const [chosenId, setChosenId] = useState<string | null>("grant")
  const [editor, setEditor] = useState<Editor>(CLOSED)
  const face = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLElement>(null)
  const theme = `${fonts} ${styles["theme"]}`

  const chosen = planner.find(chosenId)
  const middle = middleOf(chosen)
  const [aim, setAim] = useState(() => ({ middle, turn: middle === null ? 0 : -angleOf(middle) }))

  const placement = usePlacement({
    planner,
    fit: "strict",
    settle: null,
    locate: ({ x, y }) => {
      const bank = tray.current?.getBoundingClientRect()
      if (
        bank !== undefined &&
        x >= bank.left &&
        x <= bank.right &&
        y >= bank.top &&
        y <= bank.bottom
      )
        return "tray"
      const rect = face.current?.getBoundingClientRect()
      if (rect === undefined) return null
      const dx = x - rect.left - rect.width / 2
      const dy = y - rect.top - rect.height / 2
      const distance = Math.hypot(dx, dy) / (rect.width / 2)
      return distance > 0.42 && distance < 1.12
        ? minuteAt((Math.atan2(dx, -dy) * 180) / Math.PI - aim.turn)
        : null
    },
    scroller: () =>
      document.scrollingElement === null ? null : { element: document.scrollingElement, axis: "y" },
  })
  const { target, lift } = placement

  // The ring follows the chosen task, but holds still while a task is in the hand.
  if (aim.middle !== middle && target === null)
    setAim({ middle, turn: middle === null ? aim.turn : turnTo(aim.turn, middle) })

  const { focus, totals } = planner
  const held = planner.find(target?.id ?? null)
  const running = focus?.running === true
  const inHand = running ? focus.task : (chosen ?? focus?.task)
  const next = planner.scheduled.find((task) => !task.done && task.start > planner.now / 60)
  const choose = (id: string) => setChosenId(chosenId === id ? null : id)

  const grab = placement.grab
  const row = (task: Task, number: number | null) => {
    const Icon = CATEGORY_ICONS[task.category]
    return (
      <li
        key={task.id}
        className={styles["row"]}
        data-task={task.id}
        data-category={task.category}
        data-done={task.done || undefined}
        data-lifted={target?.id === task.id || undefined}
        onPointerDown={(event) => grab(event, task)}
      >
        <button
          type="button"
          data-main=""
          aria-pressed={chosenId === task.id}
          onClick={() => choose(task.id)}
        >
          <i>{task.done ? <IconCheck size={18} /> : <Icon size={18} />}</i>
          <span>
            {number !== null && <b>{number}</b>} {task.title}
          </span>
          <small>{task.start === null ? length(task.duration) : clock(task.start)}</small>
          <span className={styles["hidden"]}>
            {CATEGORY_NAMES[task.category]}
            {task.done ? ", done" : ""}
          </span>
        </button>
      </li>
    )
  }

  return (
    <main
      className={`${theme} ${styles["page"]}`}
      style={{ "--tick": `${tickMs(planner.fast)}ms` } as CSSProperties}
    >
      <Tabs.Root className={styles["tabs"]} defaultValue="day">
        <header className={styles["header"]}>
          <h1>
            {today.weekday} <span>{today.day}</span> {today.month}
          </h1>
          <Tabs.List className={styles["views"]} aria-label="View">
            <Tabs.Tab value="day">Today</Tabs.Tab>
            <Tabs.Tab value="week">The week</Tabs.Tab>
            <Tabs.Indicator className={styles["indicator"]} />
          </Tabs.List>
          <p>
            {length(totals.focused)} of {length(totals.planned)} focused, {totals.done} of{" "}
            {totals.count} done
          </p>
        </header>

        <Tabs.Panel value="day" className={styles["day"]}>
          <section
            className={styles["waiting"]}
            ref={tray}
            aria-labelledby="waiting-title"
            data-over={(target?.tray === true && held?.start !== null) || undefined}
          >
            <div className={styles["panelHead"]}>
              <h2 id="waiting-title">Unscheduled</h2>
              <button
                type="button"
                className={styles["add"]}
                onClick={() => setEditor({ open: true, id: null })}
              >
                <IconPlus size={18} aria-hidden="true" /> Add
              </button>
            </div>
            <ul>{planner.waiting.map((task) => row(task, null))}</ul>
            <p>
              {planner.waiting.length === 0
                ? "Every task has its hour. Add another, or drag an arc back here."
                : "Drag a task onto the ring to set its hour."}
            </p>
            <PaceSwitch planner={planner} className={styles["pace"]} />
          </section>

          <section className={styles["centre"]} aria-label="The day as a ring">
            <Dial
              face={face}
              turn={aim.turn}
              now={planner.now / 60}
              running={running}
              tasks={planner.scheduled}
              sessions={planner.sessions}
              chosen={chosenId}
              target={target}
              held={held}
              onGrab={grab}
              onChoose={choose}
            >
              {held !== undefined && target !== null && target.start !== null ? (
                <>
                  <p className={styles["kicker"]}>
                    {target.blocked === undefined ? "Would land at" : "No room at"}
                  </p>
                  <p
                    className={styles["numeral"]}
                    data-blocked={target.blocked === undefined ? undefined : ""}
                  >
                    <Digits value={clock(target.start)} />
                  </p>
                  <p className={styles["saying"]}>
                    {target.blocked === undefined
                      ? `${held.title}, until ${clock(target.start + held.duration)}`
                      : `It would overlap “${target.blocked.title}”`}
                  </p>
                </>
              ) : inHand === undefined ? (
                <>
                  <p className={styles["kicker"]}>It is now</p>
                  <p className={styles["numeral"]}>
                    <Digits value={clockOfSeconds(planner.now)} />
                  </p>
                  <p className={styles["saying"]}>
                    {next === undefined
                      ? "Nothing more is set for today"
                      : `${next.title} at ${clock(next.start)}`}
                  </p>
                  {next !== undefined && (
                    <div className={styles["readoutActions"]}>
                      <button
                        type="button"
                        className={styles["primary"]}
                        onClick={() => setChosenId(next.id)}
                      >
                        Turn to it
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p className={styles["kicker"]}>
                    {inHand.done ? "Done, time left" : running ? "Time left" : "Time to focus"}
                  </p>
                  <div className={styles["numeral"]} role="timer">
                    <Digits value={countdown(remainingOf(inHand))} />
                  </div>
                  <p className={styles["saying"]}>{inHand.title}</p>
                  <div className={styles["readoutActions"]}>
                    {inHand.done || remainingOf(inHand) === 0 ? (
                      <button
                        type="button"
                        className={styles["primary"]}
                        onClick={() => planner.toggleDone(inHand.id)}
                      >
                        {inHand.done ? "Open it again" : "Mark done"}
                      </button>
                    ) : running ? (
                      <button type="button" className={styles["primary"]} onClick={planner.pause}>
                        <IconPlayerPauseFilled size={18} aria-hidden="true" /> Pause
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={styles["primary"]}
                        onClick={() => planner.start(inHand.id)}
                      >
                        <IconPlayerPlayFilled size={18} aria-hidden="true" />
                        {focus?.task.id === inHand.id ? "Resume" : "Start"}
                      </button>
                    )}
                    {focus?.task.id === inHand.id &&
                      (remainingOf(inHand) === 0 ? (
                        <button
                          type="button"
                          className={styles["ghostly"]}
                          onClick={planner.extend}
                        >
                          15 more
                        </button>
                      ) : (
                        <button type="button" className={styles["ghostly"]} onClick={planner.stop}>
                          <IconPlayerStopFilled size={18} aria-hidden="true" /> Stop
                        </button>
                      ))}
                  </div>
                </>
              )}
            </Dial>
          </section>

          <div className={styles["side"]}>
            <section className={styles["agenda"]} aria-labelledby="agenda-title">
              <div className={styles["panelHead"]}>
                <h2 id="agenda-title">Agenda</h2>
              </div>
              {planner.scheduled.length === 0 && (
                <p>The ring is empty. Drag a task onto it to set its hour.</p>
              )}
              <ol>{planner.scheduled.map((task, index) => row(task, index + 1))}</ol>
            </section>
            <section className={styles["details"]} aria-labelledby="details-title">
              {chosen === undefined ? (
                <>
                  <h2 id="details-title">Nothing selected</h2>
                  <p>Choose a task and the ring turns to it.</p>
                </>
              ) : (
                <>
                  <h2 id="details-title">{chosen.title}</h2>
                  <p>
                    {CATEGORY_NAMES[chosen.category]},{" "}
                    {chosen.start === null
                      ? `${length(chosen.duration)}, no hour yet`
                      : span(chosen.start, chosen.duration)}
                    . {length(Math.floor(chosen.focused / 60))} focused.
                  </p>
                  <div className={styles["detailActions"]}>
                    <button type="button" onClick={() => planner.toggleDone(chosen.id)}>
                      <IconCheck size={18} aria-hidden="true" /> {chosen.done ? "Not done" : "Done"}
                    </button>
                    {running && focus.task.id !== chosen.id && !chosen.done && (
                      <button type="button" onClick={() => planner.start(chosen.id)}>
                        <IconClockPlay size={18} aria-hidden="true" /> Focus on this
                      </button>
                    )}
                    <button type="button" onClick={() => placement.pickUp(chosen)}>
                      <IconRotateClockwise size={18} aria-hidden="true" />{" "}
                      {chosen.start === null ? "Set on ring" : "Move"}
                    </button>
                    {chosen.start !== null && (
                      <button type="button" onClick={() => placement.shelve(chosen.id)}>
                        <IconArrowBackUp size={18} aria-hidden="true" /> Unschedule
                      </button>
                    )}
                    <button type="button" onClick={() => setEditor({ open: true, id: chosen.id })}>
                      <IconPencil size={18} aria-hidden="true" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        planner.remove(chosen.id)
                        setChosenId(null)
                      }}
                    >
                      <IconTrash size={18} aria-hidden="true" /> Remove
                    </button>
                  </div>
                </>
              )}
            </section>
          </div>
        </Tabs.Panel>

        <Tabs.Panel value="week" className={styles["weekPanel"]}>
          <Week review={review} />
        </Tabs.Panel>
      </Tabs.Root>

      {lift !== null && held !== undefined && target?.via === "pointer" && (
        <div
          ref={placement.ghost}
          className={styles["ghost"]}
          style={{ transform: `translate(${lift.x}px, ${lift.y}px)` }}
          aria-hidden="true"
        >
          <span
            data-category={held.category}
            style={{ left: lift.grip.x - lift.x + 14, top: lift.grip.y - lift.y + 14 }}
          >
            {held.title}
          </span>
        </div>
      )}
      <PlacingBar planner={planner} placement={placement} theme={theme} />
      <NoticeBar planner={planner} theme={theme} />
      <TaskDialog planner={planner} editor={editor} setEditor={setEditor} theme={theme} />
    </main>
  )
}
