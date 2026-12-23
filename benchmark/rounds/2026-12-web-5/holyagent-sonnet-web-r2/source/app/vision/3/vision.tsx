"use client"

import "@fontsource-variable/outfit"
import { Button } from "@base-ui/react/button"
import { Tabs } from "@base-ui/react/tabs"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconArrowBackUp,
  IconCheck,
  IconClockPlus,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRotateClockwise,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import {
  BEST_DAY,
  CATEGORIES,
  DAY_END,
  DAY_START,
  DAYS,
  HOURS,
  type ReviewedDay,
  type Task,
  TODAY,
  WEEK_LABEL,
  WEEK_TOTALS,
} from "../../tide/data"
import { CategoryIcon } from "../../tide/icons"
import { Announcer, FastSwitch, Hidden, Placer, WithToasts } from "../../tide/parts"
import { type Editing, TaskDialog } from "../../tide/task-dialog"
import { clock, countdown, length, span } from "../../tide/time"
import { type Placing, SHELF, usePlacement } from "../../tide/use-placement"
import { mainControl, type Planner, progress, remaining, usePlanner } from "../../tide/use-planner"

import styles from "./vision.module.css"

const vars = (values: Readonly<Record<`--${string}`, string | number>>) => values as CSSProperties

/** Vision 3, Nocturne: the day as a clock face at night. */
export function Vision() {
  return (
    <WithToasts look={styles}>
      <Nocturne />
    </WithToasts>
  )
}

// The ring runs clockwise from the start of the day to its end over 340 degrees; the last 20 are
// the night, a gap where nothing can be put.
const MINUTES_PER_DEGREE = 3
const SWEEP = (DAY_END - DAY_START) / MINUTES_PER_DEGREE
const RING = 236
const INNER = 194
const SIZE = 620

const angleOf = (minutes: number) => (minutes - DAY_START) / MINUTES_PER_DEGREE

const at = (radius: number, degrees: number) => {
  const radians = (degrees * Math.PI) / 180
  // Rounded, so the server and the browser write the same numbers.
  const round = (value: number) => Math.round(value * 100) / 100
  return { x: round(radius * Math.sin(radians)), y: round(-radius * Math.cos(radians)) }
}

/** An arc on a circle around the middle, from one angle to another. */
const arc = (radius: number, from: number, to: number) => {
  const a = at(radius, from)
  const b = at(radius, to)
  return `M ${a.x} ${a.y} A ${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${b.x} ${b.y}`
}

/** The turn closest to `current` that brings an angle to the top. */
const turnTo = (current: number, degrees: number) => {
  const difference = (((-degrees - current) % 360) + 540) % 360
  return current + difference - 180
}

const middleOf = (task: Task | undefined) =>
  task === undefined || task.start === null ? null : angleOf(task.start + task.duration / 2)

function Nocturne() {
  const planner = usePlanner()
  const [view, setView] = useState<"day" | "week">("day")
  const [editing, setEditing] = useState<Editing>(null)
  const face = useRef<HTMLDivElement>(null)

  // The ring turns when the chosen task or its hour changes, always the short way round.
  const middle = middleOf(planner.selected)
  const [turn, setTurn] = useState(() => (middle === null ? 0 : turnTo(0, middle)))
  const [turnedTo, setTurnedTo] = useState(middle)
  if (middle !== turnedTo) {
    setTurnedTo(middle)
    if (middle !== null) setTurn(turnTo(turn, middle))
  }

  const locate = (x: number, y: number) => {
    const box = face.current?.getBoundingClientRect()
    if (box === undefined || box.width === 0) return null
    const scale = SIZE / box.width
    const dx = (x - box.left - box.width / 2) * scale
    const dy = (y - box.top - box.height / 2) * scale
    const distance = Math.hypot(dx, dy)
    if (distance < 90 || distance > 330) return null
    const degrees = ((((Math.atan2(dx, -dy) * 180) / Math.PI - turn) % 360) + 720) % 360
    // In the gap of the night, the nearer end of the day counts.
    const inDay = degrees <= SWEEP ? degrees : degrees > (SWEEP + 360) / 2 ? 0 : SWEEP
    return DAY_START + inDay * MINUTES_PER_DEGREE
  }

  const placing = usePlacement({
    planner,
    rule: "strict",
    locate,
    onBegin: () => setView("day"),
  })

  // On a phone the ring may be scrolled away when a task is placed from a list below it.
  const byKeys = placing.placement?.via === "keys"
  useEffect(() => {
    if (byKeys) face.current?.parentElement?.scrollIntoView({ block: "nearest" })
  }, [byKeys])

  return (
    <div className={styles.app} data-running={planner.running || undefined}>
      <header className={styles.header}>
        <h1>
          {view === "day"
            ? `${TODAY.weekday} ${TODAY.day} ${TODAY.month}`
            : `Week of ${WEEK_LABEL}`}
        </h1>
        <ToggleGroup
          className={styles.switch}
          aria-label="View"
          value={[view]}
          onValueChange={([next]) => next !== undefined && setView(next as typeof view)}
        >
          <Toggle value="day">Day</Toggle>
          <Toggle value="week">Week</Toggle>
        </ToggleGroup>
        <button type="button" className={styles.add} onClick={() => setEditing({ task: null })}>
          <IconPlus size={18} aria-hidden="true" /> Add task
        </button>
      </header>

      {view === "day" ? (
        <main className={styles.day}>
          <Waiting planner={planner} placing={placing} />
          <section className={styles.dial} aria-label="The day as a ring">
            <div ref={face} className={styles.face}>
              <Ring planner={planner} placing={placing} turn={turn} locate={locate} />
              <Readout planner={planner} placing={placing} />
            </div>
            <Controls planner={planner} placing={placing} />
            <FastSwitch planner={planner} look={styles} />
          </section>
          <Details planner={planner} placing={placing} onEdit={(task) => setEditing({ task })} />
          <Agenda planner={planner} placing={placing} />
        </main>
      ) : (
        <Week />
      )}

      {placing.carried !== null && (
        <div
          ref={placing.ghostRef}
          className={styles.ghost}
          data-category={placing.carried.category}
          aria-hidden="true"
        >
          <CategoryIcon category={placing.carried.category} />
        </div>
      )}
      <TaskDialog
        planner={planner}
        editing={editing}
        look={styles}
        mark={(category) => (
          <span className={styles.badge} data-category={category}>
            <CategoryIcon category={category} size={16} />
          </span>
        )}
        onClose={() => setEditing(null)}
      />
      <Announcer planner={planner} />
    </div>
  )
}

/** The face itself. It repeats what the agenda lists, so a screen reader passes over it. */
function Ring({
  planner,
  placing,
  turn,
  locate,
}: {
  readonly planner: Planner
  readonly placing: Placing
  readonly turn: number
  readonly locate: (x: number, y: number) => number | null
}) {
  const { preview } = placing
  const now = angleOf(planner.now / 60)
  return (
    <svg
      className={styles.ring}
      viewBox={`${-SIZE / 2} ${-SIZE / 2} ${SIZE} ${SIZE}`}
      aria-hidden="true"
      onPointerDown={placing.pick}
      style={vars({ "--turn": `${turn}deg` })}
    >
      <g className={styles.turning}>
        <path className={styles.track} d={arc(RING, 0, SWEEP)} />
        <path className={styles.innerTrack} d={arc(INNER, 0, SWEEP)} />
        {[...HOURS, DAY_END].map((hour) => {
          const a = at(268, angleOf(hour))
          const b = at(276, angleOf(hour))
          const label = at(298, angleOf(hour))
          return (
            <g key={hour}>
              <line className={styles.tick} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
              <g transform={`translate(${label.x} ${label.y})`}>
                <text className={styles.upright}>{hour / 60}</text>
              </g>
            </g>
          )
        })}

        {planner.agenda.map((task, index) => {
          const from = angleOf(task.start) + 0.5
          const to = angleOf(task.start + task.duration) - 0.5
          const icon = at(RING, (from + to) / 2)
          const focused = progress(task)
          return (
            <g
              key={`${task.id}-${task.start}`}
              className={styles.task}
              data-category={task.category}
              data-done={task.done || undefined}
              data-selected={planner.selected?.id === task.id || undefined}
              data-carried={placing.placement?.task.id === task.id || undefined}
              style={vars({ "--wait": `${index * 60}ms` })}
            >
              <path
                className={styles.arc}
                d={arc(RING, from, to)}
                pathLength={1}
                onPointerDown={(event) => {
                  if (placing.placement?.via === "keys") return
                  const minute = locate(event.clientX, event.clientY) ?? task.start
                  placing.grab(event, task, minute - task.start)
                }}
                onClick={() => planner.select(task.id)}
              />
              <g transform={`translate(${icon.x} ${icon.y})`}>
                <g className={styles.upright}>
                  {task.done ? (
                    <IconCheck x={-11} y={-11} size={22} stroke={2.5} />
                  ) : (
                    <CategoryIcon x={-11} y={-11} size={22} category={task.category} />
                  )}
                </g>
              </g>
              {focused > 0 && (
                <path
                  className={styles.focused}
                  d={arc(INNER, from, to)}
                  pathLength={1}
                  strokeDasharray={`${focused} 1`}
                />
              )}
            </g>
          )
        })}

        {preview !== null && (
          <path
            className={styles.preview}
            data-blocked={preview.blocker !== null || undefined}
            d={arc(
              RING,
              angleOf(preview.start) + 0.5,
              angleOf(preview.start + preview.task.duration) - 0.5,
            )}
          />
        )}

        <g className={styles.present} style={{ transform: `rotate(${now}deg)` }}>
          <line className={styles.hand} x1={0} x2={0} y1={-INNER + 14} y2={-RING - 30} />
          <line className={styles.presentTick} x1={0} x2={0} y1={-RING - 30} y2={-RING + 30} />
        </g>
      </g>
    </svg>
  )
}

/** The one large readout in the middle: what is happening, or would happen, now. */
function Readout({ planner, placing }: { readonly planner: Planner; readonly placing: Placing }) {
  const { placement } = placing
  const { focusTask, timer } = planner
  const blocked = placement?.over === true && placement.blocker !== null
  const [figure, caption] =
    placement !== null
      ? placement.over
        ? [
            clock(placement.start),
            blocked
              ? `taken by “${placement.blocker}”`
              : `“${placement.task.title}”, until ${clock(placement.start + placement.task.duration)}`,
          ]
        : [
            clock(planner.minute),
            placement.overShelf
              ? `let go to take “${placement.task.title}” off the day`
              : `carry “${placement.task.title}” to the ring`,
          ]
      : focusTask === undefined
        ? [clock(planner.minute), "nothing is chosen"]
        : [
            countdown(remaining(focusTask)),
            timer === null
              ? focusTask.done
                ? `was left when “${focusTask.title}” was done`
                : `to go on “${focusTask.title}”`
              : {
                  running: `left on “${focusTask.title}”`,
                  paused: `left, paused on “${focusTask.title}”`,
                  finished: `time is up on “${focusTask.title}”`,
                }[timer.status],
          ]
  return (
    <div className={styles.readout} data-blocked={blocked || undefined}>
      <p className={styles.figure} role={placement === null ? "timer" : undefined}>
        {figure}
      </p>
      <p className={styles.caption}>{caption}</p>
    </div>
  )
}

function Controls({ planner, placing }: { readonly planner: Planner; readonly placing: Placing }) {
  const { focusTask, timer } = planner
  const main = mainControl(planner)
  if (placing.placement?.via === "keys")
    return (
      <div className={styles.controls}>
        <Placer placing={placing} look={styles} />
      </div>
    )
  return (
    <div className={styles.controls}>
      <Button
        className={styles.start}
        focusableWhenDisabled
        disabled={main.disabled}
        onClick={main.run}
      >
        {main.kind === "pause" ? (
          <IconPlayerPauseFilled size={18} aria-hidden="true" />
        ) : main.kind === "done" ? (
          <IconCheck size={18} aria-hidden="true" />
        ) : (
          <IconPlayerPlayFilled size={18} aria-hidden="true" />
        )}
        {main.label}
      </Button>
      {timer?.status === "finished" && focusTask !== undefined ? (
        <Button className={styles.ghostButton} onClick={() => planner.extend(focusTask)}>
          Add 15 min
        </Button>
      ) : (
        <Button
          className={styles.ghostButton}
          focusableWhenDisabled
          disabled={timer === null}
          onClick={planner.stop}
        >
          <IconPlayerStopFilled size={16} aria-hidden="true" /> Stop
        </Button>
      )}
    </div>
  )
}

function Waiting({ planner, placing }: { readonly planner: Planner; readonly placing: Placing }) {
  return (
    <section
      className={styles.waiting}
      aria-labelledby="waiting-title"
      data-target={placing.placement?.overShelf || undefined}
      {...SHELF}
    >
      <h2 id="waiting-title">Unscheduled</h2>
      {planner.waiting.length === 0 ? (
        <p className={styles.empty}>Every task has its hour. Carry one back here to free it.</p>
      ) : (
        <ul>
          {planner.waiting.map((task) => (
            <li
              key={task.id}
              data-carried={placing.placement?.task.id === task.id || undefined}
              data-done={task.done || undefined}
            >
              <button
                type="button"
                className={styles.item}
                data-task={task.id}
                aria-pressed={planner.selected?.id === task.id}
                onPointerDown={(event) => placing.grab(event, task)}
                onClick={() => planner.select(task.id)}
              >
                <span className={styles.badge} data-category={task.category}>
                  {task.done ? (
                    <IconCheck size={18} stroke={2.5} aria-label="Done:" />
                  ) : (
                    <CategoryIcon category={task.category} />
                  )}
                </span>
                <span className={styles.itemText}>
                  <span>{task.title}</span>
                  <span>
                    {CATEGORIES[task.category]}, {length(task.duration)}
                  </span>
                </span>
              </button>
              <button
                type="button"
                className={styles.put}
                aria-label={`Set on the ring: ${task.title}`}
                title="Set on the ring"
                onClick={() => placing.begin(task)}
              >
                <IconClockPlus size={20} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Agenda({ planner, placing }: { readonly planner: Planner; readonly placing: Placing }) {
  return (
    <section className={styles.agenda} aria-labelledby="agenda-title">
      <h2 id="agenda-title">Agenda</h2>
      <p className={styles.sum}>
        {length(planner.totals.focused)} focused of {length(planner.totals.planned)}
      </p>
      <ol>
        {planner.agenda.map((task) => (
          <li key={task.id} data-done={task.done || undefined}>
            <button
              type="button"
              className={styles.entry}
              data-task={task.id}
              data-category={task.category}
              aria-pressed={planner.selected?.id === task.id}
              onPointerDown={(event) => placing.grab(event, task)}
              onClick={() => planner.select(task.id)}
            >
              <time>{clock(task.start)}</time>
              {task.done ? (
                <IconCheck size={18} stroke={2.5} aria-label="Done:" />
              ) : (
                <CategoryIcon category={task.category} />
              )}
              <span>{task.title}</span>
              <Hidden>
                {CATEGORIES[task.category]}, {length(task.duration)}
              </Hidden>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Details({
  planner,
  placing,
  onEdit,
}: {
  readonly planner: Planner
  readonly placing: Placing
  readonly onEdit: (task: Task) => void
}) {
  const { selected } = planner
  if (selected === undefined)
    return (
      <section className={styles.details} aria-label="Selected task">
        <h2>No task selected</h2>
        <p>Choose one on the ring or in a list.</p>
      </section>
    )
  return (
    <section className={styles.details} aria-label="Selected task">
      <h2>{selected.title}</h2>
      <p>
        {CATEGORIES[selected.category]},{" "}
        {selected.start === null
          ? `${length(selected.duration)}, unscheduled`
          : span(selected.start, selected.duration)}
        , {length(Math.floor(selected.focused / 60))} focused
      </p>
      <div className={styles.verbs}>
        {planner.timer !== null && planner.focusTask?.id !== selected.id && (
          <button type="button" onClick={() => planner.focus(selected)}>
            <IconPlayerPlayFilled size={16} aria-hidden="true" /> Focus
          </button>
        )}
        <button type="button" onClick={() => planner.toggleDone(selected)}>
          <IconCheck size={18} aria-hidden="true" /> {selected.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={() => placing.begin(selected)}>
          <IconRotateClockwise size={18} aria-hidden="true" />{" "}
          {selected.start === null ? "Set" : "Move"}
        </button>
        <button type="button" onClick={() => onEdit(selected)}>
          <IconPencil size={18} aria-hidden="true" /> Edit
        </button>
        {selected.start !== null && (
          <button type="button" onClick={() => planner.unschedule(selected)}>
            <IconArrowBackUp size={18} aria-hidden="true" /> Unschedule
          </button>
        )}
        <button type="button" onClick={() => planner.remove(selected)}>
          <IconTrash size={18} aria-hidden="true" /> Remove
        </button>
      </div>
    </section>
  )
}

const shareOf = ({ totals }: ReviewedDay) => totals.focused / totals.planned

function Week() {
  return (
    <main className={styles.week}>
      <p className={styles.weekSum}>
        <strong>{length(WEEK_TOTALS.focused)}</strong> focused of {length(WEEK_TOTALS.planned)}{" "}
        planned, {WEEK_TOTALS.done} of {WEEK_TOTALS.count} tasks done
      </p>
      <Tabs.Root defaultValue={BEST_DAY.short}>
        <Tabs.List className={styles.rings} aria-label="Days of the week">
          {DAYS.map((day, index) => (
            <Tabs.Tab key={day.short} value={day.short} className={styles.dayTab}>
              <span className={styles.dayRing} style={vars({ "--wait": `${index * 90}ms` })}>
                <svg viewBox="-60 -60 120 120" aria-hidden="true">
                  <circle r={50} />
                  <path d={arc(50, 0, Math.min(359.9, shareOf(day) * 360))} pathLength={1} />
                </svg>
                <span>{Math.round(shareOf(day) * 100)}%</span>
              </span>
              <span className={styles.dayName}>{day.weekday}</span>
              <span className={styles.dayTime}>{length(day.totals.focused)}</span>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {DAYS.map((day) => (
          <Tabs.Panel key={day.short} value={day.short} className={styles.dayPanel}>
            <h2>
              {day.weekday} {day.day} {TODAY.month}
            </h2>
            <p>
              {length(day.totals.focused)} of {length(day.totals.planned)}, {day.totals.done} of{" "}
              {day.totals.count} done
            </p>
            <ul>
              {day.tasks.map((entry) => (
                <li key={entry.start}>
                  <span className={styles.badge} data-category={entry.category}>
                    <CategoryIcon category={entry.category} />
                  </span>
                  <span className={styles.itemText}>
                    <span>{entry.title}</span>
                    <span>
                      {clock(entry.start)}, {CATEGORIES[entry.category]}
                    </span>
                  </span>
                  <span className={styles.outcome}>
                    <span>
                      {entry.focused} of {entry.planned} min
                    </span>
                    <span>{entry.done ? "Done" : "Left open"}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </main>
  )
}
