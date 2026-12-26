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
  IconRipple,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react"

import {
  type FormRequest,
  NoticeRegion,
  PlacingBar,
  TaskDialog,
  Tip,
  useFollow,
} from "../../tide/controls"
import { CATEGORY_NAMES, DAY_END, DAY_START, EXAMPLE_NOW, SLOT, type Task } from "../../tide/data"
import { type DragPoint, prefersReducedMotion, useTaskDrag } from "../../tide/drag"
import { CategoryIcon } from "../../tide/icons"
import { usePlacing } from "../../tide/placing"
import { focusSoon, nearestFree, type Planner, usePlanner } from "../../tide/planner"
import { calendarDate, clockTime, duration, span, timer, useToday } from "../../tide/time"
import { useView } from "../../tide/view"
import { WeekSheet } from "./week-sheet"

import styles from "./river.module.css"

const VIEWS = ["day", "week"] as const
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => DAY_START + i * 60)

type Target = { readonly kind: "slot"; readonly start: number } | { readonly kind: "shelf" }

const at = (start: number, minutes: number) =>
  ({ "--from": start - DAY_START, "--length": minutes }) as CSSProperties

const inside = (box: DOMRect | undefined, x: number, y: number) =>
  box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

/** The drifting edge of the water: two swells of one period each, drawn twice to loop. */
function Waves() {
  return (
    <div className={styles.waves} aria-hidden="true">
      <svg viewBox="0 0 2880 40" preserveAspectRatio="none">
        <path d="M0 22 C120 4 240 4 360 22 S600 40 720 22 S960 4 1080 22 S1320 40 1440 22 S1680 4 1800 22 S2040 40 2160 22 S2400 4 2520 22 S2760 40 2880 22 V40 H0 Z" />
      </svg>
      <svg viewBox="0 0 2880 40" preserveAspectRatio="none">
        <path d="M0 20 C80 32 160 32 240 20 S400 8 480 20 S640 32 720 20 S880 8 960 20 S1120 32 1200 20 S1360 8 1440 20 S1600 32 1680 20 S1840 8 1920 20 S2080 32 2160 20 S2320 8 2400 20 S2560 32 2640 20 S2800 8 2880 20 V40 H0 Z" />
      </svg>
    </div>
  )
}

export function River({ builtOn, fonts }: { readonly builtOn: number; readonly fonts: string }) {
  const theme = `${fonts} ${styles.theme}`
  const planner = usePlanner()
  const placing = usePlacing(planner, "skip")
  const [view, open] = useView(VIEWS, "day")
  const [request, setRequest] = useState<FormRequest | null>(null)
  const date = calendarDate(useToday(builtOn))
  const scroller = useRef<HTMLDivElement>(null)
  const water = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)

  const scrollTo = (minutes: number, smooth: boolean) => {
    const area = scroller.current
    const box = water.current
    if (area === null || box === null) return
    const x = ((minutes - DAY_START) / (DAY_END - DAY_START)) * box.offsetWidth
    area.scrollTo({
      left: x - area.clientWidth * 0.36,
      behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto",
    })
  }
  const drift = (direction: number) => {
    const area = scroller.current
    area?.scrollBy({
      left: direction * area.clientWidth * 0.6,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    })
  }

  const first = useRef(() => scrollTo(EXAMPLE_NOW / 60, false))
  useEffect(() => first.current(), [])
  useFollow(placing.held?.start ?? null, (start) => scrollTo(start, true))

  const locate = (point: DragPoint, id: string): Target | null => {
    const task = planner.tasks.find((other) => other.id === id)
    if (task === undefined) return null
    const box = water.current?.getBoundingClientRect()
    if (box !== undefined && inside(scroller.current?.getBoundingClientRect(), point.x, point.y)) {
      const wanted = DAY_START + ((point.left - box.left) / box.width) * (DAY_END - DAY_START)
      const start = nearestFree(
        planner.tasks,
        Math.round(wanted / SLOT) * SLOT,
        task.minutes,
        task.id,
      )
      return start === null ? null : { kind: "slot", start }
    }
    if (task.start !== null && inside(shelf.current?.getBoundingClientRect(), point.x, point.y))
      return { kind: "shelf" }
    return null
  }

  const { drag, ghostRef, begin } = useTaskDrag<Target>({
    locate,
    scroller,
    axis: "x",
    settle: { duration: 520, easing: "cubic-bezier(0.22, 0.7, 0.2, 1)" },
    onDrop: (id, target) => {
      if (target?.kind === "slot") planner.schedule(id, target.start)
      else if (target?.kind === "shelf") planner.unschedule(id)
    },
  })
  const dragged = planner.tasks.find((task) => task.id === drag?.id)
  const landing =
    placing.held !== null
      ? { start: placing.held.start, minutes: placing.held.task.minutes }
      : drag?.target?.kind === "slot" && dragged !== undefined
        ? { start: drag.target.start, minutes: dragged.minutes }
        : null

  const place = (id: string) => {
    scroller.current?.scrollIntoView({ block: "nearest" })
    placing.begin(id)
  }

  const { totals, selected } = planner
  const task = planner.active ?? selected
  const planShare = totals.planned === 0 ? 0 : Math.min(1, totals.focused / totals.planned)
  const short = planner.scheduled.filter((other) => other.minutes < 30)

  return (
    <Tooltip.Provider>
      <main className={`${theme} ${styles.page}`}>
        <header className={styles.header}>
          <div className={styles.heading}>
            <h1>
              {date.weekday},{" "}
              <span className={styles.date}>
                {date.day} {date.month}
              </span>
            </h1>
            <div className={styles.actions}>
              <button type="button" className={styles.quiet} onClick={() => open("week")}>
                <IconRipple size={20} stroke={1.75} aria-hidden="true" />
                Last week
              </button>
              <button
                type="button"
                className={styles.quiet}
                onClick={() => setRequest({ task: null })}
              >
                <IconPlus size={20} stroke={1.75} aria-hidden="true" />
                Add task
              </button>
            </div>
          </div>
          <div className={styles.plan}>
            <div className={styles.thread} style={{ "--share": planShare } as CSSProperties}>
              <i />
            </div>
            <p>
              {duration(totals.focused)} of {duration(totals.planned)} focused, {totals.done} of{" "}
              {totals.tasks} tasks done
            </p>
            <div className={styles.steer}>
              <button type="button" onClick={() => drift(-1)}>
                <IconChevronLeft size={18} aria-hidden="true" />
                Earlier
              </button>
              <button type="button" onClick={() => scrollTo(planner.now / 60, true)}>
                Now
              </button>
              <button type="button" onClick={() => drift(1)}>
                Later
                <IconChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        <section className={styles.band} aria-label="The day">
          <Waves />
          <div className={styles.scroller} ref={scroller}>
            <div className={styles.water} ref={water}>
              {planner.sessions.map((session) => (
                <div
                  key={`${session.taskId}-${session.from}`}
                  className={styles.deep}
                  style={at(
                    session.from / 60,
                    Math.max(0, (session.to ?? planner.now) - session.from) / 60,
                  )}
                />
              ))}
              {HOURS.map((hour) => (
                <span key={hour} className={styles.hour} style={at(hour, 0)} aria-hidden="true">
                  {clockTime(hour)}
                </span>
              ))}
              <div className={styles.present} style={at(planner.now / 60, 0)}>
                <span>Now {clockTime(planner.now / 60)}</span>
              </div>
              <ol className={styles.blocks}>
                {planner.scheduled.map((other) => (
                  <Block
                    key={other.id}
                    task={other}
                    planner={planner}
                    lifted={drag?.id === other.id || placing.held?.task.id === other.id}
                    room={(short[short.indexOf(other) + 1]?.start ?? DAY_END) - (other.start ?? 0)}
                    onPress={(event) => begin(event, other.id, "exact")}
                  />
                ))}
              </ol>
              {landing !== null && (
                <div className={styles.landing} style={at(landing.start, landing.minutes)}>
                  <span>{clockTime(landing.start)}</span>
                </div>
              )}
            </div>
          </div>
        </section>

        <div className={styles.row}>
          {placing.held !== null ? (
            <PlacingBar
              placing={placing}
              className={styles.placing}
              axis="left and right"
              icons={[
                <IconChevronLeft key="left" size={20} aria-hidden="true" />,
                <IconChevronRight key="right" size={20} aria-hidden="true" />,
              ]}
            />
          ) : selected === undefined ? (
            <p className={styles.hint}>Select a task to start, move or change it.</p>
          ) : (
            <Actions
              task={selected}
              planner={planner}
              onPlace={place}
              onEdit={() => setRequest({ task: selected })}
            />
          )}
        </div>

        <div className={styles.lower}>
          <section
            className={styles.shelf}
            ref={shelf}
            aria-labelledby="river-shelf"
            data-over={drag?.target?.kind === "shelf" ? "" : undefined}
          >
            <h2 id="river-shelf">Waiting on the bank</h2>
            {planner.waiting.length === 0 ? (
              <p className={styles.hint}>The bank is clear. Add a task or bring one back here.</p>
            ) : (
              <ul>
                {planner.waiting.map((other) => (
                  <li
                    key={other.id}
                    className={styles.chip}
                    data-box={other.id}
                    data-category={other.category}
                    data-done={other.done ? "" : undefined}
                    data-selected={selected?.id === other.id ? "" : undefined}
                    data-lifted={drag?.id === other.id ? "" : undefined}
                  >
                    <button
                      type="button"
                      data-task={other.id}
                      aria-pressed={selected?.id === other.id}
                      onPointerDown={(event) => begin(event, other.id, "corner")}
                      onClick={() => planner.select(other.id)}
                    >
                      {other.done ? (
                        <IconCheck size={18} aria-hidden="true" />
                      ) : (
                        <CategoryIcon category={other.category} />
                      )}
                      <span>{other.title}</span>
                      <small>{duration(other.minutes)}</small>
                    </button>
                    {!other.done && (
                      <Tip label="Place on the river" className={`${theme} ${styles.tip}`}>
                        <button
                          type="button"
                          className={styles.chipPlace}
                          aria-label={`Place ${other.title} on the river`}
                          onClick={() => place(other.id)}
                        >
                          <IconCalendarPlus size={18} stroke={1.75} aria-hidden="true" />
                        </button>
                      </Tip>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <Focus task={task} planner={planner} />
        </div>

        {drag !== null && dragged !== undefined && (
          <div
            className={styles.ghost}
            ref={ghostRef}
            data-category={dragged.category}
            aria-hidden="true"
          >
            <CategoryIcon category={dragged.category} />
            {dragged.title}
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
        <WeekSheet
          open={view === "week"}
          onClose={() => open("day")}
          builtOn={builtOn}
          theme={theme}
        />
      </main>
    </Tooltip.Provider>
  )
}

function Block({
  task,
  planner,
  lifted,
  room,
  onPress,
}: {
  readonly task: Task
  readonly planner: Planner
  readonly lifted: boolean
  /** The minutes until the next block that needs its name under it. */
  readonly room: number
  readonly onPress: (event: React.PointerEvent<Element>) => void
}) {
  if (task.start === null) return null
  const selected = planner.selected?.id === task.id
  return (
    <li
      className={styles.block}
      style={
        {
          ...at(task.start, task.minutes),
          "--share": planner.share(task),
          "--room": Math.min(room, 75),
        } as CSSProperties
      }
      data-box={task.id}
      data-category={task.category}
      data-short={task.minutes < 30 ? "" : undefined}
      data-narrow={task.minutes < 45 ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-selected={selected ? "" : undefined}
      data-active={planner.active?.id === task.id ? "" : undefined}
      data-lifted={lifted ? "" : undefined}
    >
      <button
        type="button"
        data-task={task.id}
        aria-pressed={selected}
        onPointerDown={onPress}
        onClick={() => planner.select(task.id)}
      >
        <span className={styles.badge}>
          {task.done ? (
            <IconCheck size={18} stroke={2.25} aria-hidden="true" />
          ) : (
            <CategoryIcon category={task.category} />
          )}
        </span>
        <b>{task.title}</b>
        <small>{span(task.start, task.minutes)}</small>
        <i className={styles.level} aria-hidden="true" />
      </button>
    </li>
  )
}

function Actions({
  task,
  planner,
  onPlace,
  onEdit,
}: {
  readonly task: Task
  readonly planner: Planner
  readonly onPlace: (id: string) => void
  readonly onEdit: () => void
}) {
  const running = planner.running && planner.active?.id === task.id
  const action = (icon: ReactNode, label: string, act: () => void, disabled = false) => (
    <button type="button" onClick={act} disabled={disabled}>
      {icon}
      {label}
    </button>
  )
  const look = { size: 18, stroke: 1.75, "aria-hidden": true } as const
  return (
    <fieldset className={styles.tools} aria-label={`Actions for ${task.title}`}>
      <p>
        <b>{task.title}</b>
        <span>
          {running ? `${timer(planner.remaining(task))} left` : CATEGORY_NAMES[task.category]},{" "}
          {task.start === null ? duration(task.minutes) : span(task.start, task.minutes)}
        </span>
      </p>
      <div>
        {action(<IconCheck {...look} />, task.done ? "Not done" : "Done", () =>
          planner.toggle(task.id),
        )}
        {running
          ? action(<IconPlayerPause {...look} />, "Pause", planner.pause)
          : action(
              <IconPlayerPlay {...look} />,
              "Start focus",
              () => planner.start(task.id),
              task.done || planner.remaining(task) <= 0,
            )}
        {action(
          task.start === null ? <IconCalendarPlus {...look} /> : <IconArrowsMove {...look} />,
          task.start === null ? "Place" : "Move",
          () => onPlace(task.id),
          task.done,
        )}
        {action(
          <IconArrowBackUp {...look} />,
          "To the shelf",
          () => planner.unschedule(task.id),
          task.start === null,
        )}
        {action(<IconPencil {...look} />, "Edit", onEdit)}
        {action(<IconTrash {...look} />, "Remove", () => {
          planner.remove(task.id)
          focusSoon("[data-task]")
        })}
      </div>
    </fieldset>
  )
}

function Focus({ task, planner }: { readonly task: Task | undefined; readonly planner: Planner }) {
  if (task === undefined)
    return (
      <section className={styles.focus} aria-labelledby="river-focus">
        <h2 id="river-focus">Focus</h2>
        <p className={styles.hint}>Select a task and let the tide in.</p>
      </section>
    )
  const active = planner.active?.id === task.id
  const running = active && planner.running
  const over = planner.remaining(task) <= 0
  const readout = timer(planner.remaining(task))
  return (
    <section
      className={styles.focus}
      aria-labelledby="river-focus"
      data-running={running ? "" : undefined}
    >
      <div className={styles.about}>
        <h2 id="river-focus">{task.title}</h2>
        <p>
          {task.start === null
            ? `${duration(task.minutes)}, not placed yet`
            : `${span(task.start, task.minutes)}, ${duration(task.minutes)}`}
        </p>
      </div>
      <div className={styles.run}>
        <p className={styles.readout} role="timer" aria-label={`${readout} left`}>
          {readout}
        </p>
        <div className={styles.controls}>
          {task.done ? (
            <p className={styles.hint}>This one is done.</p>
          ) : over ? (
            <>
              <button
                type="button"
                className={styles.primary}
                onClick={() => {
                  planner.toggle(task.id)
                  focusSoon(`[data-task="${CSS.escape(task.id)}"]`)
                }}
              >
                <IconCheck size={20} aria-hidden="true" />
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
                <IconPlayerPause size={20} aria-hidden="true" />
              ) : (
                <IconPlayerPlay size={20} aria-hidden="true" />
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
              <IconPlayerStop size={20} aria-hidden="true" />
              Stop
            </button>
          )}
        </div>
      </div>
      <div className={styles.basin} style={{ "--share": planner.share(task) } as CSSProperties}>
        <div className={styles.fill} aria-hidden="true">
          <svg viewBox="0 0 16 192" preserveAspectRatio="none">
            <path d="M0 0 H8 C16 12 16 20 8 32 S0 52 8 64 S16 84 8 96 S0 116 8 128 S16 148 8 160 S0 180 8 192 H0 Z" />
          </svg>
        </div>
        <p>
          {duration(Math.floor(planner.focused(task.id) / 60))} of {duration(task.minutes)} focused
        </p>
      </div>
    </section>
  )
}
