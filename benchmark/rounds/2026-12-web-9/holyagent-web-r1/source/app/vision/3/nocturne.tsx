"use client"

import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCalendarPlus,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { type FormRequest, NoticeRegion, PlacingBar, TaskDialog, Tip } from "../../tide/controls"
import { CATEGORY_NAMES, DAY_END, DAY_START, SLOT, type Task } from "../../tide/data"
import { type DragPoint, prefersReducedMotion, useTaskDrag } from "../../tide/drag"
import { CategoryIcon } from "../../tide/icons"
import { usePlacing } from "../../tide/placing"
import { conflictAt, focusSoon, type Planner, usePlanner } from "../../tide/planner"
import { calendarDate, clockTime, duration, span, timer, useToday } from "../../tide/time"
import { useView } from "../../tide/view"
import { readRing, Ring, useTurn } from "./ring"
import { Week } from "./week"

import styles from "./nocturne.module.css"

const VIEWS = ["day", "week"] as const

type Target =
  | { readonly kind: "slot"; readonly start: number; readonly conflict: string | null }
  | { readonly kind: "list" }

const inside = (box: DOMRect | undefined, x: number, y: number) =>
  box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

/** Numerals in cells of one width, so a running readout does not shift. */
function Numerals({ text }: { readonly text: string }) {
  return (
    <span
      className={styles.numerals}
      style={{ "--chars": text.length } as CSSProperties}
      aria-hidden="true"
    >
      {text.split("").map((char, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- a cell is its place in the readout
        <i key={index} data-colon={char === ":" ? "" : undefined}>
          {char}
        </i>
      ))}
    </span>
  )
}

export function Nocturne({ builtOn, fonts }: { readonly builtOn: number; readonly fonts: string }) {
  const theme = `${fonts} ${styles.theme}`
  const planner = usePlanner()
  const placing = usePlacing(planner, "block")
  const [view, open] = useView(VIEWS, "day")
  const [request, setRequest] = useState<FormRequest | null>(null)
  const today = useToday(builtOn)
  const date = calendarDate(today)
  const turn = useTurn(planner.selected)
  const ring = useRef<HTMLDivElement>(null)
  const waiting = useRef<HTMLElement>(null)

  /** Changes the view under a cross-fade where the browser can draw one. */
  const show = (next: (typeof VIEWS)[number]) => {
    if (!("startViewTransition" in document) || prefersReducedMotion()) return open(next)
    const change = document.startViewTransition(() => flushSync(() => open(next)))
    // A change that is overtaken by the next one is skipped, which is fine.
    for (const promise of [change.ready, change.finished, change.updateCallbackDone])
      promise.catch(() => undefined)
  }

  const locate = (point: DragPoint, id: string): Target | null => {
    const task = planner.tasks.find((other) => other.id === id)
    const box = ring.current?.getBoundingClientRect()
    if (task === undefined || box === undefined) return null
    if (task.start !== null && inside(waiting.current?.getBoundingClientRect(), point.x, point.y))
      return { kind: "list" }
    const minutes = readRing(box, turn, point.x, point.y)
    if (minutes === null) return null
    const wanted = Math.round((minutes - task.minutes / 2) / SLOT) * SLOT
    const start = Math.min(DAY_END - task.minutes, Math.max(DAY_START, wanted))
    return {
      kind: "slot",
      start,
      conflict: conflictAt(planner.tasks, start, task.minutes, id)?.title ?? null,
    }
  }

  const showRing = () =>
    ring.current?.scrollIntoView({
      block: "nearest",
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    })

  const { drag, ghostRef, begin } = useTaskDrag<Target>({
    locate,
    // On a phone the ring is above the lists, so it comes to the task that is carried to it.
    onStart: showRing,
    onDrop: (id, target) => {
      const title = planner.tasks.find((task) => task.id === id)?.title ?? "The task"
      if (target?.kind === "list") planner.unschedule(id)
      else if (target?.kind === "slot" && target.conflict !== null)
        planner.say(
          `${title} does not fit at ${clockTime(target.start)}: it would overlap ${target.conflict}.`,
        )
      else if (target?.kind === "slot") planner.schedule(id, target.start)
    },
  })
  const dragged = planner.tasks.find((task) => task.id === drag?.id)

  const landing =
    placing.held !== null
      ? {
          start: placing.held.start,
          minutes: placing.held.task.minutes,
          conflict: placing.held.conflict?.title ?? null,
        }
      : drag?.target?.kind === "slot" && dragged !== undefined
        ? {
            start: drag.target.start,
            minutes: dragged.minutes,
            conflict: drag.target.conflict,
          }
        : null

  const place = (id: string) => {
    placing.begin(id)
    showRing()
  }

  const { selected, totals } = planner
  const task = planner.active ?? selected

  return (
    <Tooltip.Provider>
      <div className={`${theme} ${styles.page}`}>
        <header className={styles.header}>
          <h1>
            {date.weekday}, {date.day} {date.month}
          </h1>
          <p>
            {duration(totals.focused)} of {duration(totals.planned)} focused
          </p>
          <nav aria-label="Day or week">
            <button type="button" aria-pressed={view === "day"} onClick={() => show("day")}>
              Day
            </button>
            <button type="button" aria-pressed={view === "week"} onClick={() => show("week")}>
              Week
            </button>
          </nav>
          <button type="button" className={styles.add} onClick={() => setRequest({ task: null })}>
            <IconPlus size={20} stroke={1.75} aria-hidden="true" />
            Add task
          </button>
        </header>

        {view === "week" ? (
          <Week today={today} />
        ) : (
          <main className={styles.day}>
            <section
              className={styles.waiting}
              ref={waiting}
              aria-labelledby="night-waiting"
              data-over={drag?.target?.kind === "list" ? "" : undefined}
            >
              <h2 id="night-waiting">Waiting</h2>
              {planner.waiting.length === 0 ? (
                <p className={styles.quiet}>
                  Nothing is waiting. Add a task, or drag one off the ring to here.
                </p>
              ) : (
                <ul>
                  {planner.waiting.map((other) => (
                    <li
                      key={other.id}
                      className={styles.entry}
                      data-category={other.category}
                      data-done={other.done ? "" : undefined}
                      data-selected={selected?.id === other.id ? "" : undefined}
                      data-lifted={drag?.id === other.id ? "" : undefined}
                    >
                      <button
                        type="button"
                        className={styles.main}
                        data-task={other.id}
                        data-drag=""
                        aria-pressed={selected?.id === other.id}
                        onPointerDown={(event) => begin(event, other.id, "corner")}
                        onClick={() => planner.select(other.id)}
                      >
                        <Orb task={other} />
                        <span>
                          {other.title}
                          <small>{duration(other.minutes)}</small>
                        </span>
                      </button>
                      {!other.done && (
                        <Tip label="Place on the ring" className={`${theme} ${styles.tip}`}>
                          <button
                            type="button"
                            className={styles.icon}
                            aria-label={`Place ${other.title} on the ring`}
                            onClick={() => place(other.id)}
                          >
                            <IconCalendarPlus size={20} stroke={1.75} aria-hidden="true" />
                          </button>
                        </Tip>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={styles.clock} aria-label="The ring of the day">
              <Ring
                planner={planner}
                turn={turn}
                ref={ring}
                landing={
                  landing === null ? null : { ...landing, blocked: landing.conflict !== null }
                }
                liftedId={drag?.id ?? placing.held?.task.id}
                onPress={(event, id) => begin(event, id, "corner")}
              >
                {landing !== null ? (
                  <Aim landing={landing} title={(placing.held?.task ?? dragged)?.title ?? ""}>
                    {placing.held !== null && (
                      <PlacingBar
                        placing={placing}
                        className={styles.placing}
                        axis="left and right"
                        icons={[
                          <IconChevronLeft key="left" size={22} aria-hidden="true" />,
                          <IconChevronRight key="right" size={22} aria-hidden="true" />,
                        ]}
                      />
                    )}
                  </Aim>
                ) : (
                  <Readout task={task} planner={planner} />
                )}
              </Ring>
            </section>

            <div className={styles.side}>
              <section className={styles.agenda} aria-labelledby="night-agenda">
                <h2 id="night-agenda">Agenda</h2>
                {planner.scheduled.length === 0 ? (
                  <p className={styles.quiet}>The ring is empty. Drag a task onto it.</p>
                ) : (
                  <ol>
                    {planner.scheduled.map((other) => (
                      <li
                        key={other.id}
                        className={styles.entry}
                        data-category={other.category}
                        data-done={other.done ? "" : undefined}
                        data-selected={selected?.id === other.id ? "" : undefined}
                      >
                        <button
                          type="button"
                          className={styles.main}
                          data-task={other.id}
                          aria-pressed={selected?.id === other.id}
                          onClick={() => planner.select(other.id)}
                        >
                          <time>{clockTime(other.start ?? 0)}</time>
                          <span>{other.title}</span>
                        </button>
                        <button
                          type="button"
                          className={styles.check}
                          aria-pressed={other.done}
                          aria-label={`${other.title}, done`}
                          onClick={() => planner.toggle(other.id)}
                        >
                          <i>
                            {other.done ? (
                              <IconCheck size={16} stroke={2.5} aria-hidden="true" />
                            ) : (
                              <CategoryIcon category={other.category} size={16} />
                            )}
                          </i>
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
              {selected !== undefined && (
                <Details
                  key={selected.id}
                  task={selected}
                  planner={planner}
                  onEdit={() => setRequest({ task: selected })}
                  onPlace={place}
                />
              )}
            </div>
          </main>
        )}

        {drag !== null && dragged !== undefined && (
          <div
            className={styles.ghost}
            ref={ghostRef}
            data-category={dragged.category}
            aria-hidden="true"
          >
            <div>
              <CategoryIcon category={dragged.category} />
              {dragged.title}
            </div>
          </div>
        )}

        <NoticeRegion planner={planner} className={styles.notice} />
        <TaskDialog
          planner={planner}
          request={request}
          onClose={() => setRequest(null)}
          theme={theme}
          styles={styles}
          mark={(category) => <CategoryIcon category={category} />}
        />
      </div>
    </Tooltip.Provider>
  )
}

/** The glowing mark of a task: its category's tone and icon, or a check once it is done. */
function Orb({ task }: { readonly task: Task }) {
  return (
    <i className={styles.orb}>
      {task.done ? (
        <IconCheck size={18} stroke={2.5} aria-hidden="true" />
      ) : (
        <CategoryIcon category={task.category} />
      )}
    </i>
  )
}

/** The readout while a task is held over the ring: where it would land, or why it cannot. */
function Aim({
  landing,
  title,
  children,
}: {
  readonly landing: {
    readonly start: number
    readonly minutes: number
    readonly conflict: string | null
  }
  readonly title: string
  readonly children: React.ReactNode
}) {
  return (
    <div className={styles.readout} data-blocked={landing.conflict === null ? undefined : ""}>
      <p className={styles.caption}>{title}</p>
      <Numerals text={clockTime(landing.start)} />
      <p className={styles.sub}>
        {landing.conflict === null
          ? `until ${clockTime(landing.start + landing.minutes)}`
          : `overlaps ${landing.conflict}`}
      </p>
      {children === false ? <div className={styles.controls} /> : children}
    </div>
  )
}

function Readout({
  task,
  planner,
}: {
  readonly task: Task | undefined
  readonly planner: Planner
}) {
  if (task === undefined || task.done) {
    const time = clockTime(planner.now / 60)
    return (
      <div className={styles.readout}>
        <p className={styles.caption}>{task === undefined ? "Now" : `${task.title} is done`}</p>
        <Numerals text={time} />
        <p className={styles.srOnly}>{time}</p>
        <p className={styles.sub}>Select a task to focus on it</p>
      </div>
    )
  }
  const active = planner.active?.id === task.id
  const running = active && planner.running
  const over = planner.remaining(task) <= 0
  const text = timer(planner.remaining(task))
  return (
    <div className={styles.readout} data-category={task.category}>
      <p className={styles.caption}>{task.title}</p>
      <div role="timer" aria-label={`${text} left`}>
        <Numerals text={text} />
      </div>
      <p className={styles.sub}>
        {over ? "Time is up" : `left of ${duration(task.minutes)}`}
        {active && !running && !over ? ", paused" : ""}
      </p>
      <div className={styles.controls}>
        {over ? (
          <>
            <button
              type="button"
              className={styles.primary}
              onClick={() => {
                planner.toggle(task.id)
                focusSoon(`[data-task="${CSS.escape(task.id)}"]`)
              }}
            >
              Mark done
            </button>
            <button
              type="button"
              className={styles.secondary}
              data-timer-main=""
              onClick={() => {
                planner.extend(task.id)
                focusSoon("[data-timer-main]")
              }}
            >
              Add 15 min
            </button>
          </>
        ) : (
          <button
            type="button"
            className={styles.primary}
            data-timer-main=""
            onClick={() => (running ? planner.pause() : planner.start(task.id))}
          >
            {running ? (
              <IconPlayerPause size={20} stroke={1.75} aria-hidden="true" />
            ) : (
              <IconPlayerPlay size={20} stroke={1.75} aria-hidden="true" />
            )}
            {running ? "Pause" : active ? "Resume" : "Start focus"}
          </button>
        )}
        {active && !over && (
          <button
            type="button"
            className={styles.secondary}
            onClick={() => {
              planner.stop()
              focusSoon("[data-timer-main]")
            }}
          >
            <IconPlayerStop size={20} stroke={1.75} aria-hidden="true" />
            Stop
          </button>
        )}
      </div>
    </div>
  )
}

function Details({
  task,
  planner,
  onEdit,
  onPlace,
}: {
  readonly task: Task
  readonly planner: Planner
  readonly onEdit: () => void
  readonly onPlace: (id: string) => void
}) {
  const other = planner.active !== undefined && planner.active.id !== task.id
  const look = { size: 18, stroke: 1.75, "aria-hidden": true } as const
  return (
    <section
      className={styles.details}
      aria-labelledby="night-details"
      data-category={task.category}
    >
      <h2 id="night-details">{task.title}</h2>
      <p>
        <CategoryIcon category={task.category} size={16} />
        {CATEGORY_NAMES[task.category]},{" "}
        {task.start === null ? duration(task.minutes) : span(task.start, task.minutes)}
      </p>
      <div>
        {other && !task.done && planner.remaining(task) > 0 && (
          <button type="button" data-wide="" onClick={() => planner.start(task.id)}>
            <IconPlayerPlay {...look} />
            Focus on this instead
          </button>
        )}
        <button type="button" onClick={() => planner.toggle(task.id)}>
          <IconCheck {...look} />
          {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={onEdit}>
          <IconPencil {...look} />
          Edit
        </button>
        <button type="button" onClick={() => onPlace(task.id)} disabled={task.done}>
          {task.start === null ? <IconCalendarPlus {...look} /> : <IconArrowsMove {...look} />}
          {task.start === null ? "Place" : "Move"}
        </button>
        {task.start !== null && (
          <button type="button" onClick={() => planner.unschedule(task.id)}>
            <IconArrowBackUp {...look} />
            Take off
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            planner.remove(task.id)
            focusSoon("[data-task]")
          }}
        >
          <IconTrash {...look} />
          Remove
        </button>
      </div>
    </section>
  )
}
