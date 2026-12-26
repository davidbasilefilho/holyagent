"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import {
  IconArrowBackUp,
  IconCheck,
  IconGripVertical,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRotateClockwise,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { categoryName, type Task } from "../../tide/data"
import { type Draft, type Placement, PlacingBar, usePlacement } from "../../tide/placement"
import { Messages, Stage } from "../../tide/stage"
import { scrollBehavior, type Tide, useMedia, useTide } from "../../tide/store"
import { type Editor, TaskDialog, useEditor } from "../../tide/task-form"
import {
  clockTime,
  dayOfMonth,
  length,
  monthName,
  shortDate,
  shortWeekday,
  span,
  timerText,
  weekday,
} from "../../tide/time"
import { minuteOf } from "./dial"
import { Ring, useTurn } from "./ring"
import { WeekRings } from "./week-rings"

import styles from "./nocturne.module.css"

export function NocturneVision() {
  return <Stage className={styles["ground"]} render={(live) => <Nocturne live={live} />} />
}

const within = (box: DOMRect | undefined, x: number, y: number) =>
  box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

function Nocturne({ live }: { readonly live: boolean }) {
  const tide = useTide(live)
  const editor = useEditor()
  const [root, setRoot] = useState<HTMLElement | null>(null)
  const [view, setView] = useState<"day" | "week">("day")
  const narrow = useMedia("(max-width: 719px)")
  const dial = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)
  const turn = useRef(0)

  const placement = usePlacement({
    tide,
    strict: true,
    centered: true,
    minuteAt: (x, y) => {
      const box = dial.current?.getBoundingClientRect()
      if (box === undefined) return null
      const dx = x - box.left - box.width / 2
      const dy = y - box.top - box.height / 2
      const reach = Math.hypot(dx, dy) / box.width
      if (reach > 0.56 || reach < 0.16) return null
      return minuteOf((Math.atan2(dx, -dy) * 180) / Math.PI - turn.current)
    },
    pileAt: (x, y) => within(list.current?.getBoundingClientRect(), x, y),
    onLift: () =>
      dial.current?.scrollIntoView({
        block: "nearest",
        behavior: "instant",
      }),
  })
  const { draft } = placement
  const { timed, timer } = tide

  return (
    <div
      ref={setRoot}
      className={styles["page"]}
      data-placing={draft?.by === "keys" ? "" : undefined}
    >
      <header className={styles["header"]}>
        <Link href="/" prefetch={false} className={styles["brand"]}>
          Tide
        </Link>
        <h1>
          {narrow
            ? `${shortWeekday(tide.today)} ${shortDate(tide.today)}`
            : `${weekday(tide.today)}, ${dayOfMonth(tide.today)} ${monthName(tide.today)}`}
        </h1>
        {timed === undefined ? null : (
          <span className={styles["mini"]}>
            {timer?.running ? "" : "Paused "}
            {timerText(tide.remainingOf(timed))}
          </span>
        )}
        <nav className={styles["views"]} aria-label="Views">
          {(["day", "week"] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-current={view === id ? "page" : undefined}
              onClick={() => setView(id)}
            >
              {id === "day" ? "Today" : "Last week"}
            </button>
          ))}
        </nav>
      </header>

      {view === "week" ? (
        <WeekRings today={tide.today} />
      ) : (
        <main className={styles["main"]}>
          <section
            ref={list}
            className={styles["waiting"]}
            aria-labelledby="night-waiting"
            data-target={draft?.overPile && draft.task.start !== null ? "" : undefined}
          >
            <div className={styles["head"]}>
              <h2 id="night-waiting">Unscheduled</h2>
              <button type="button" className={styles["add"]} onClick={editor.add}>
                <IconPlus aria-hidden="true" size={18} /> New task
              </button>
            </div>
            {tide.waiting.length === 0 ? (
              <p className={styles["quiet"]}>
                Every task has its hour. Drag an arc here to take it off the ring.
              </p>
            ) : (
              <ul>
                {tide.waiting.map((task) => (
                  <li
                    key={task.id}
                    data-category={task.category}
                    data-moving={draft?.task.id === task.id ? "" : undefined}
                    data-selected={tide.selected?.id === task.id ? "" : undefined}
                    data-done={task.done ? "" : undefined}
                    onPointerDown={(event) => placement.carry(event, task)}
                  >
                    <button
                      type="button"
                      className={styles["entry"]}
                      aria-pressed={tide.selected?.id === task.id}
                      onClick={() => tide.select(task.id)}
                    >
                      <span className={styles["tone"]}>
                        <CategoryIcon category={task.category} />
                      </span>
                      <span>
                        <strong>{task.title}</strong>
                        <small>
                          {length(task.duration)}, {categoryName(task.category)}
                        </small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={styles["grip"]}
                      data-grip=""
                      data-lift={task.id}
                      aria-label={`Set ${task.title} on the ring`}
                      onClick={() => placement.lift(task)}
                    >
                      <IconGripVertical aria-hidden="true" size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles["clock"]} aria-label="The day as a ring">
            <TurningRing tide={tide} placement={placement} dial={dial} turnRef={turn}>
              <Readout tide={tide} draft={draft} />
            </TurningRing>
          </section>

          <div className={styles["side"]}>
            <Details tide={tide} editor={editor} placement={placement} />
            <Agenda tide={tide} />
          </div>
        </main>
      )}

      <PlacingBar
        placement={placement}
        className={styles["placing"]}
        backLabel="Unschedule"
        dropLabel="Set it here"
        earlier="Earlier"
        later="Later"
      />
      {draft?.by === "pointer" ? (
        <div
          ref={placement.ghost}
          className={styles["ghost"]}
          data-category={draft.task.category}
          aria-hidden="true"
        >
          <span className={styles["tone"]}>
            <CategoryIcon category={draft.task.category} />
          </span>
          {draft.task.title}
        </div>
      ) : null}
      <TaskDialog
        tide={tide}
        editor={editor}
        container={root}
        theme={styles["form"]}
        mark={(category) => <CategoryIcon category={category} />}
        lengths="slider"
        unscheduled="Unscheduled"
      />
      <Messages tide={tide} container={root} />
    </div>
  )
}

interface TurningRingProps {
  readonly tide: Tide
  readonly placement: Placement
  readonly dial: RefObject<HTMLDivElement | null>
  readonly turnRef: RefObject<number>
  readonly children: ReactNode
}

/** The ring, turned so that the selected task, or the one being set by keyboard, is at the top. */
function TurningRing({ tide, placement, dial, turnRef, children }: TurningRingProps) {
  const { draft } = placement
  const placed = draft?.by === "keys" && draft.start !== null ? draft.start : null
  const { selected } = tide
  const top =
    placed !== null && draft !== null
      ? placed + draft.task.duration / 2
      : selected !== undefined && selected.start !== null
        ? selected.start + selected.duration / 2
        : null
  const rotation = useTurn(top, tide.now, turnRef)
  return (
    <Ring ref={dial} tide={tide} placement={placement} rotation={rotation}>
      {children}
    </Ring>
  )
}

/** A numeral whose digits each keep their place, so nothing shifts as it counts. */
function Numeral({ text }: { readonly text: string }) {
  return (
    <span
      className={styles["numeral"]}
      aria-hidden="true"
      data-long={text.length > 5 ? "" : undefined}
    >
      {text.split("").map((character, index) => (
        <span
          // The digits are places in the numeral: their order is what they are.
          // oxlint-disable-next-line react/no-array-index-key
          key={index}
          data-narrow={character === ":" ? "" : undefined}
        >
          {character}
        </span>
      ))}
    </span>
  )
}

/** The middle of the ring: one readout that says what is happening. */
function Readout({ tide, draft }: { readonly tide: Tide; readonly draft: Draft | null }) {
  const { timer, timed, selected } = tide
  if (draft !== null) {
    const { start, conflict, overPile, task } = draft
    return (
      <div className={styles["readout"]} data-taken={conflict === null ? undefined : ""}>
        <p>
          {overPile ? "Off the ring" : start === null ? "Bring it to the ring" : "Would start at"}
        </p>
        <Numeral text={start === null ? "00:00" : clockTime(start)} />
        <p className={styles["subject"]}>
          {conflict !== null && conflict.start !== null
            ? `Taken by ${conflict.title} until ${clockTime(conflict.start + conflict.duration)}`
            : start === null
              ? task.title
              : `${task.title}, until ${clockTime(start + task.duration)}`}
        </p>
      </div>
    )
  }
  const task = timed ?? selected
  if (task === undefined)
    return (
      <div className={styles["readout"]}>
        <p>It is now</p>
        <Numeral text={clockTime(tide.now)} />
        <p className={styles["subject"]}>
          {tide.next === undefined
            ? "Nothing more is set for today"
            : `${tide.next.title} at ${clockTime(tide.next.start ?? 0)}`}
        </p>
      </div>
    )
  const remaining = tide.remainingOf(task)
  const text = timerText(remaining)
  return (
    <div className={styles["readout"]}>
      <p>
        {remaining < 0
          ? "Over the plan"
          : timer?.running === false
            ? "Paused, time left"
            : "Time left"}
      </p>
      <div role="timer" aria-label={`${text} ${remaining < 0 ? "over the plan" : "left"}`}>
        <Numeral text={text} />
      </div>
      <p className={styles["subject"]}>{task.title}</p>
      <div className={styles["controls"]}>
        {timer?.running ? (
          <button type="button" className={styles["primary"]} onClick={tide.pause}>
            <IconPlayerPauseFilled aria-hidden="true" size={18} /> Pause
          </button>
        ) : (
          <button type="button" className={styles["primary"]} onClick={() => tide.start(task)}>
            <IconPlayerPlayFilled aria-hidden="true" size={18} />
            {timer === null ? "Start focus" : "Resume"}
          </button>
        )}
        {timer === null ? null : (
          <button type="button" className={styles["second"]} onClick={tide.stop}>
            <IconPlayerStopFilled aria-hidden="true" size={18} /> Stop
          </button>
        )}
      </div>
    </div>
  )
}

interface DetailsProps {
  readonly tide: Tide
  readonly editor: Editor
  readonly placement: Placement
}

function Details({ tide, editor, placement }: DetailsProps) {
  const task = tide.selected
  return (
    <section className={styles["details"]} aria-labelledby="night-details">
      <h2 id="night-details">{task === undefined ? "Nothing selected" : task.title}</h2>
      {task === undefined ? (
        <p className={styles["quiet"]}>Pick a task from the list or the ring to see it here.</p>
      ) : (
        <>
          <p className={styles["quiet"]}>
            {task.start === null ? length(task.duration) : span(task.start, task.duration)},{" "}
            {categoryName(task.category)}, {length(tide.focusedOn(task) / 60)} focused
          </p>
          <div className={styles["actions"]}>
            {tide.timed === undefined || tide.timed.id === task.id ? null : (
              <button type="button" onClick={() => tide.start(task)}>
                <IconPlayerPlayFilled aria-hidden="true" size={16} /> Focus on this
              </button>
            )}
            <button type="button" onClick={() => tide.toggle(task)}>
              <IconCheck aria-hidden="true" size={18} /> {task.done ? "Reopen" : "Complete"}
            </button>
            <button type="button" onClick={() => placement.lift(task)}>
              <IconRotateClockwise aria-hidden="true" size={18} />
              {task.start === null ? "Set on ring" : "Move"}
            </button>
            <button type="button" onClick={() => editor.edit(task)}>
              <IconPencil aria-hidden="true" size={18} /> Edit
            </button>
            {task.start === null ? null : (
              <button type="button" onClick={() => tide.place(task, null)}>
                <IconArrowBackUp aria-hidden="true" size={18} /> Unschedule
              </button>
            )}
            <button type="button" onClick={() => tide.remove(task)}>
              <IconTrash aria-hidden="true" size={18} /> Remove
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function Agenda({ tide }: { readonly tide: Tide }) {
  const list = useRef<HTMLOListElement>(null)
  const chosen = tide.selected?.id
  // Where the agenda scrolls on its own, the selected task stays in sight.
  useEffect(() => {
    const area = list.current
    const row = area?.querySelector<HTMLElement>("[data-selected]")
    if (chosen === undefined || !area || !row) return
    const outer = area.getBoundingClientRect()
    const inner = row.getBoundingClientRect()
    const past = Math.max(0, inner.bottom - outer.bottom) + Math.min(0, inner.top - outer.top)
    if (past !== 0) area.scrollBy({ top: past, behavior: scrollBehavior() })
  }, [chosen])
  return (
    <section className={styles["agenda"]} aria-labelledby="night-agenda">
      <div className={styles["head"]}>
        <h2 id="night-agenda">Agenda</h2>
        <span className={styles["quiet"]}>
          {length(tide.totals.focused / 60)} of {length(tide.totals.planned)}
        </span>
      </div>
      <ol ref={list}>
        {tide.scheduled.map((task) => (
          <AgendaRow key={task.id} task={task} tide={tide} />
        ))}
      </ol>
    </section>
  )
}

function AgendaRow({ task, tide }: { readonly task: Task; readonly tide: Tide }) {
  return (
    <li
      data-category={task.category}
      data-selected={tide.selected?.id === task.id ? "" : undefined}
      data-done={task.done ? "" : undefined}
    >
      <button
        type="button"
        className={styles["entry"]}
        aria-pressed={tide.selected?.id === task.id}
        onClick={() => tide.select(task.id)}
      >
        <time>{clockTime(task.start ?? 0)}</time>
        <strong>{task.title}</strong>
      </button>
      <Checkbox.Root
        className={styles["check"] ?? ""}
        checked={task.done}
        onCheckedChange={() => tide.toggle(task)}
        aria-label={`Complete ${task.title}`}
      >
        <Checkbox.Indicator className={styles["tick"] ?? ""}>
          <IconCheck aria-hidden="true" size={14} stroke={3} />
        </Checkbox.Indicator>
      </Checkbox.Root>
    </li>
  )
}
