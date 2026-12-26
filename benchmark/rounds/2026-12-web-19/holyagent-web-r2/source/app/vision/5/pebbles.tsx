"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconArrowBackUp,
  IconArrowsVertical,
  IconBottle,
  IconCalendarWeek,
  IconCheck,
  IconCurrentLocation,
  IconPencil,
  IconPlayerPlay,
  IconPlus,
  IconRipple,
  IconStack2,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type MouseEvent, type RefObject, useEffect, useRef, useState } from "react"

import {
  type Category,
  CATEGORY_NAMES,
  DAY_END,
  DAY_START,
  pastWeek,
  summarizeWeek,
  type Task,
} from "../../tide/data"
import { useTaskDrag } from "../../tide/drag"
import { CATEGORY_ICONS } from "../../tide/icons"
import {
  Announcer,
  cx,
  Digits,
  FocusControls,
  Hidden,
  PlaceBar,
  SpeedSwitch,
  Stage,
  TaskDialog,
  Tip,
  useEditor,
} from "../../tide/kit"
import { reveal, scrollRegion, useOpenAt, useShift } from "../../tide/motion"
import {
  describe,
  nearestFree,
  type Planner,
  progress,
  remaining,
  snap,
  usePlanner,
} from "../../tide/planner"
import { clock, countdown, fullDate, length, span, weekday } from "../../tide/time"

import styles from "./pebbles.module.css"

const HOUR = 96
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => index)
/** A spring that passes its goal a little and settles. The stylesheet holds the same curve. */
const DROP = {
  duration: 720,
  easing:
    "linear(0, 0.035 2.1%, 0.281 6.7%, 0.723 12.9%, 0.938 16.7%, 1.077, 1.121, 1.149 24.3%, 1.154 29.9%, 1.129 32.8%, 1.051 39.6%, 1.017 43.1%, 0.977 51%, 0.975 57.1%, 0.997 69.8%, 1.003 76.9%, 1)",
}

const offset = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR

/** The stream: where its middle runs at a time of the day, and how far its banks are from there. */
const BANK = 44
const middle = (minutes: number) =>
  108 + 22 * Math.sin(((minutes - DAY_START) / (DAY_END - DAY_START)) * Math.PI * 9)

const bank = (side: -1 | 1) =>
  Array.from({ length: (DAY_END - DAY_START) / 7.5 + 1 }, (_, index) => {
    const minutes = DAY_START + index * 7.5
    return `${(middle(minutes) + side * BANK).toFixed(1)} ${offset(minutes).toFixed(1)}`
  })

const STREAM = `M${bank(-1).join(" L")} L${bank(1).toReversed().join(" L")} Z`
const CURRENT = `M${bank(-1)
  .map((_, index) => {
    const minutes = DAY_START + index * 7.5
    return `${(middle(minutes) + 12 * Math.sin(index / 5)).toFixed(1)} ${offset(minutes).toFixed(1)}`
  })
  .join(" L")}`

/** A pebble's width: its area grows with the length of its task. */
const girth = (minutes: number) => Math.min(88, Math.round(8.2 * Math.sqrt(minutes)))

export function Pebbles({ fonts }: { readonly fonts: string }) {
  return <Stage theme={cx(styles.theme, fonts)} day={Day} />
}

function Pebble({
  category,
  size,
  shape = 0,
  state,
  bare = false,
}: {
  readonly category: Category
  readonly size: number
  /** Picks one of a few outlines, so neighbours differ. */
  readonly shape?: number
  readonly state?: "done" | "planned" | undefined
  /** Leaves out the icon, for a pebble too small to hold one. */
  readonly bare?: boolean
}) {
  const Icon = state === "done" ? IconCheck : CATEGORY_ICONS[category]
  return (
    <span
      className={styles.pebble}
      data-category={category}
      data-shape={shape % 4}
      data-state={state}
      style={{ width: size, height: Math.round(size * 0.9) }}
      aria-hidden="true"
    >
      {!bare && <Icon size={Math.max(15, Math.round(size * 0.38))} stroke={2.25} />}
    </span>
  )
}

const mark = (category: Category) => <Pebble category={category} size={22} bare />

const VIEWS = [
  ["pile", "Pile", IconStack2],
  ["stream", "Stream", IconRipple],
  ["jar", "Jar", IconBottle],
  ["week", "Week", IconCalendarWeek],
] as const

type View = (typeof VIEWS)[number][0]

function Day({ today }: { readonly today: Date }) {
  const planner = usePlanner(today)
  const editor = useEditor()
  const [view, setView] = useState<View>("stream")
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)

  const startAt = (y: number, id: string) => {
    const task = planner.tasks.find((item) => item.id === id)
    const top = track.current?.getBoundingClientRect().top
    if (task === undefined || top === undefined) return null
    const start = snap(DAY_START + ((y - top) / HOUR) * 60, task.duration)
    return nearestFree(planner.tasks, id, task.duration, start)
  }

  const { drag, ghostRef, handle } = useTaskDrag({
    locate: (held, id) => {
      const box = scroller.current?.getBoundingClientRect()
      const inside =
        box !== undefined &&
        held.x > box.left &&
        held.x < box.right &&
        held.y > box.top &&
        held.y < box.bottom
      return inside ? startAt(held.top, id) : null
    },
    drop: planner.schedule,
    lift: () => setView("stream"),
    scroller,
    landing: DROP,
  })
  const dragged = planner.tasks.find((task) => task.id === drag?.id)

  const place = (id: string) => {
    if (planner.beginPlacing(id)) setView("stream")
  }
  const begin = (id: string) => {
    if (planner.start(id)) setView("jar")
  }

  const slot =
    dragged !== undefined && drag !== null && drag.start !== null
      ? { task: dragged, start: drag.start }
      : planner.placing
  const { placing, selected, stats } = planner

  return (
    <main className={styles.page} data-view={view}>
      <header className={styles.header}>
        <Link href="/" prefetch={false} className={styles.brand}>
          Tide
        </Link>
        <h1 className={styles.date}>{fullDate(today)}</h1>
        <p className={styles.stats}>
          {stats.done} of {stats.total} pebbles done, {length(stats.focused)} in the jar
        </p>
        <button type="button" className={styles.primary} data-focus="home" onClick={editor.add}>
          <IconPlus size={20} stroke={2.5} aria-hidden="true" /> New task
        </button>
      </header>

      <div className={styles.deck}>
        <Pile planner={planner} dragged={drag?.id} handle={handle} onPlace={place} />
        <section className={cx(styles.panel, styles.stream)} aria-labelledby="stream-title">
          <div className={styles.head}>
            <h2 id="stream-title">Today’s stream</h2>
            <button
              type="button"
              className={styles.quiet}
              onClick={() =>
                scrollRegion(scroller.current, {
                  top: offset(planner.now) - (scroller.current?.clientHeight ?? 0) / 3,
                })
              }
            >
              <IconCurrentLocation size={18} aria-hidden="true" /> Now
            </button>
          </div>
          <Stream
            planner={planner}
            scroller={scroller}
            track={track}
            slot={slot}
            dragged={drag?.id}
            handle={handle}
            startAt={startAt}
          />
        </section>
        <Jar planner={planner} />
        <Week today={today} />
      </div>

      {placing !== null ? (
        <div className={styles.dock}>
          <PlaceBar planner={planner} key={placing.task.id} />
        </div>
      ) : (
        selected !== undefined &&
        dragged === undefined && (
          <div className={styles.dock} data-for="task">
            <Actions
              planner={planner}
              task={selected}
              onPlace={place}
              onStart={begin}
              onEdit={editor.edit}
            />
          </div>
        )
      )}

      <ToggleGroup
        aria-label="Part of the planner"
        className={styles.bar}
        value={[view]}
        onValueChange={([next]) => next !== undefined && setView(next)}
      >
        {VIEWS.map(([value, name, Icon]) => (
          <Toggle key={value} value={value} className={styles.barItem}>
            <Icon size={22} aria-hidden="true" />
            {value === "jar" && planner.active !== undefined ? (
              <span>
                <Hidden>{name} </Hidden>
                {countdown(remaining(planner.active))}
              </span>
            ) : (
              name
            )}
          </Toggle>
        ))}
      </ToggleGroup>

      {dragged !== undefined && (
        <div ref={ghostRef} className={styles.ghost} aria-hidden="true">
          <Pebble
            category={dragged.category}
            size={girth(dragged.duration)}
            shape={dragged.number}
          />
          <span>{dragged.title}</span>
        </div>
      )}
      <Announcer planner={planner} />
      <TaskDialog
        planner={planner}
        editor={editor}
        mark={mark}
        preview={(draft) => (
          <div className={styles.preview}>
            <Pebble category={draft.category} size={girth(draft.duration)} />
          </div>
        )}
      />
    </main>
  )
}

type Handle = ReturnType<typeof useTaskDrag>["handle"]

function Pile({
  planner,
  dragged,
  handle,
  onPlace,
}: {
  readonly planner: Planner
  readonly dragged: string | undefined
  readonly handle: Handle
  readonly onPlace: (id: string) => void
}) {
  const list = useRef<HTMLUListElement>(null)
  const { selected, waiting } = planner
  useShift(list, waiting.map(({ id }) => id).join(), DROP)
  return (
    <section className={cx(styles.panel, styles.pile)} aria-labelledby="pile-title">
      <div className={styles.head}>
        <h2 id="pile-title">The pile</h2>
      </div>
      {waiting.length === 0 && (
        <p className={styles.empty}>The pile is gone. Every pebble rests in the stream.</p>
      )}
      <ul ref={list} className={styles.tray}>
        {waiting.map((task) => (
          <li
            key={task.id}
            data-item={task.id}
            data-dragged={dragged === task.id || undefined}
            {...handle(task.id)}
          >
            <button
              type="button"
              className={styles.waiting}
              data-focus={task.id}
              aria-pressed={selected?.id === task.id}
              onClick={() => planner.select(selected?.id === task.id ? null : task.id)}
            >
              <span className={styles.rest}>
                <Pebble
                  category={task.category}
                  size={girth(task.duration)}
                  shape={task.number}
                  state={task.done ? "done" : undefined}
                />
              </span>
              <span className={styles.card} data-done={task.done || undefined}>
                <strong>{task.title}</strong> <small>{length(task.duration)}</small>
                <Hidden>
                  , {CATEGORY_NAMES[task.category]}
                  {task.done && ", done"}
                </Hidden>
              </span>
            </button>
            <Tip label="Set in the stream">
              <button
                type="button"
                className={styles.launch}
                aria-label={`Set in the stream: ${task.title}`}
                onClick={() => onPlace(task.id)}
              >
                <IconRipple size={18} aria-hidden="true" />
              </button>
            </Tip>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Stream({
  planner,
  scroller,
  track,
  slot,
  dragged,
  handle,
  startAt,
}: {
  readonly planner: Planner
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly track: RefObject<HTMLDivElement | null>
  readonly slot: { readonly task: Task; readonly start: number } | null
  readonly dragged: string | undefined
  readonly handle: Handle
  readonly startAt: (y: number, id: string) => number | null
}) {
  const { now, placing, selected, timer } = planner
  useOpenAt(scroller, ({ clientHeight }) => ({ top: offset(now) - clientHeight / 3 }))

  const from = placing === null ? null : offset(placing.start)
  const size = placing === null ? 0 : offset(DAY_START + placing.task.duration)
  useEffect(() => {
    if (from !== null) reveal(scroller.current, "y", from, from + size, 104)
  }, [from, size, scroller])

  // The task in hand stays clear of the row of actions over the foot of the hours.
  const top =
    selected?.start === undefined || selected.start === null ? null : offset(selected.start)
  const height = selected === undefined ? 0 : offset(DAY_START + selected.duration)
  useEffect(() => {
    if (top !== null) reveal(scroller.current, "y", top, top + height, 104)
  }, [top, height, scroller])

  const pick = (event: MouseEvent) => {
    if (placing === null) return
    const start = startAt(event.clientY - size / 2, placing.task.id)
    if (start !== null) planner.placeNear(start)
  }

  return (
    <div className={styles.scroller} ref={scroller}>
      {/* A press picks the slot while one is chosen; the bar's buttons and arrow keys do the same. */}
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events */}
      <div className={styles.track} ref={track} style={{ height: offset(DAY_END) }} onClick={pick}>
        <div aria-hidden="true">
          <svg className={styles.water} width="220" height={offset(DAY_END)}>
            <path className={styles.bed} d={STREAM} />
            <path className={styles.current} d={CURRENT} />
          </svg>
          {HOURS.filter((index) => Math.abs(now - DAY_START - index * 60) > 14).map((index) => (
            <span
              key={index}
              className={styles.hour}
              style={{ top: index * HOUR, left: middle(DAY_START + index * 60) - BANK - 42 }}
            >
              {clock(DAY_START + index * 60)}
            </span>
          ))}
          {now >= DAY_START && (
            <span
              className={styles.now}
              style={{ top: offset(now), left: middle(now) - BANK - 50, width: BANK * 2 + 50 }}
            >
              <span>{clock(now)}</span>
            </span>
          )}
        </div>
        <ol className={styles.tasks}>
          {planner.scheduled.map((task) => {
            const running = timer?.id === task.id
            const start = task.start ?? 0
            return (
              <li
                key={task.id}
                style={{
                  top: offset(start),
                  left: middle(start + task.duration / 2) - BANK,
                  height: offset(DAY_START + task.duration),
                }}
              >
                <button
                  type="button"
                  className={styles.task}
                  data-block={task.id}
                  data-focus={task.id}
                  data-short={task.duration < 30 || undefined}
                  data-running={running || undefined}
                  data-dragged={dragged === task.id || placing?.task.id === task.id || undefined}
                  aria-pressed={selected?.id === task.id}
                  onClick={() => planner.select(selected?.id === task.id ? null : task.id)}
                  {...handle(task.id)}
                >
                  <span className={styles.lane}>
                    <Pebble
                      category={task.category}
                      size={girth(task.duration)}
                      shape={task.number}
                      state={task.done ? "done" : undefined}
                    />
                  </span>
                  <span className={styles.card} data-done={task.done || undefined}>
                    <strong>{task.title}</strong>
                    {task.duration >= 45 && (
                      <small aria-hidden="true">
                        {running
                          ? `${countdown(remaining(task))} left`
                          : span(start, task.duration)}
                      </small>
                    )}
                    <Hidden>
                      {describe(task).slice(task.title.length)}, {CATEGORY_NAMES[task.category]}
                    </Hidden>
                    {task.focused > 0 && !task.done && (
                      <span className={styles.wet} aria-hidden="true">
                        <span style={{ transform: `scaleX(${progress(task)})` }} />
                      </span>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
        {slot !== null && (
          <div
            className={styles.outline}
            style={{
              transform: `translate(${middle(slot.start + slot.task.duration / 2) - BANK}px, ${offset(slot.start)}px)`,
              height: offset(DAY_START + slot.task.duration),
            }}
            aria-hidden="true"
          >
            <span
              style={{
                width: girth(slot.task.duration),
                height: Math.round(girth(slot.task.duration) * 0.9),
              }}
            />
            <strong>{span(slot.start, slot.task.duration)}</strong>
          </div>
        )}
      </div>
    </div>
  )
}

function Actions({
  planner,
  task,
  onPlace,
  onStart,
  onEdit,
}: {
  readonly planner: Planner
  readonly task: Task
  readonly onPlace: (id: string) => void
  readonly onStart: (id: string) => void
  readonly onEdit: (id: string) => void
}) {
  const scheduled = task.start !== null
  const icon = { size: 20, "aria-hidden": true } as const
  return (
    <fieldset className={styles.actions} aria-label={`Actions for ${task.title}`}>
      {planner.timer?.id !== task.id && (
        <button type="button" onClick={() => onStart(task.id)}>
          <IconPlayerPlay {...icon} /> Focus
        </button>
      )}
      <button type="button" onClick={() => planner.toggleDone(task.id)}>
        <IconCheck {...icon} /> {task.done ? "Reopen" : "Done"}
      </button>
      <button type="button" onClick={() => onPlace(task.id)}>
        <IconArrowsVertical {...icon} /> {scheduled ? "Move" : "Set"}
      </button>
      {scheduled && (
        <button type="button" onClick={() => planner.unschedule(task.id)}>
          <IconArrowBackUp {...icon} /> To pile
        </button>
      )}
      <button type="button" onClick={() => onEdit(task.id)}>
        <IconPencil {...icon} /> Edit
      </button>
      <button type="button" onClick={() => planner.remove(task.id)}>
        <IconTrash {...icon} /> Remove
      </button>
    </fieldset>
  )
}

/** Minutes of focus each small pebble in the jar stands for. */
const PIECE = 5

/** Where each small pebble rests: rows from the bottom up, every other one shifted by half. */
const packing = (count: number) => {
  const across = Math.min(6, Math.max(3, Math.ceil(Math.sqrt(count * 1.1))))
  const size = 100 / (across + 0.5)
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / across)
    return {
      left: ((index % across) + (row % 2) / 2) * size,
      row,
      size,
    }
  })
}

function Jar({ planner }: { readonly planner: Planner }) {
  const task = planner.active ?? planner.selected ?? planner.next
  if (task === undefined)
    return (
      <section className={cx(styles.panel, styles.jar)} aria-labelledby="jar-title">
        <h2 id="jar-title">The jar</h2>
        <p className={styles.empty}>Set a pebble in the stream, then focus on it here.</p>
      </section>
    )
  const status = planner.timer?.id === task.id ? planner.timer.status : "idle"
  const pieces = packing(task.duration / PIECE)
  const settled = Math.floor((task.focused / 60 + 0.001) / PIECE)
  const share = progress(task)
  return (
    <section
      className={cx(styles.panel, styles.jar)}
      aria-labelledby="jar-title"
      data-status={status}
    >
      <h2 id="jar-title">
        <Hidden>The jar: </Hidden>
        {task.title}
      </h2>
      <div className={styles.glass} aria-hidden="true">
        <div className={styles.inside}>
          <div
            className={styles.level}
            data-empty={share === 0 || undefined}
            style={{ transform: `translateY(${(1 - share * 0.86) * 100}%)` }}
          >
            <svg viewBox="0 0 400 24" preserveAspectRatio="none">
              <path d="M0 12 q25 -12 50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 V24 H0 Z" />
            </svg>
          </div>
          {pieces.map(({ left, row, size }, index) => (
            <span
              // A piece is its place in the jar.
              // oxlint-disable-next-line react/no-array-index-key
              key={`${task.id}:${index}`}
              className={styles.piece}
              data-category={task.category}
              data-shape={index % 4}
              data-settled={index < settled || undefined}
              style={{
                left: `${left}%`,
                width: `${size}%`,
                // Rows of round stones nest, so each rises by less than a whole stone.
                marginBottom: `${row * size * 0.86}%`,
              }}
            />
          ))}
        </div>
      </div>
      <div className={styles.readout}>
        <Digits seconds={remaining(task)} className={styles.numerals} />
        <p>
          {status === "up"
            ? "The jar is full"
            : `${length(task.focused / 60)} in the jar of ${length(task.duration)}`}
        </p>
      </div>
      <div className={styles.controls}>
        <FocusControls
          planner={planner}
          task={task}
          primary={styles.primary}
          quiet={styles.quiet}
        />
      </div>
      <SpeedSwitch planner={planner} />
    </section>
  )
}

function Week({ today }: { readonly today: Date }) {
  const days = pastWeek(today)
  const week = summarizeWeek(days)
  return (
    <section className={cx(styles.panel, styles.week)} aria-labelledby="week-title">
      <div className={styles.head}>
        <h2 id="week-title">Last week</h2>
      </div>
      <p className={styles.sum}>
        <strong>{length(week.focused)}</strong> focused of {length(week.planned)} planned,{" "}
        <strong>{week.done}</strong> of {week.tasks} pebbles finished
      </p>
      <Tabs.Root defaultValue={days.indexOf(week.best)} className={styles.days}>
        <Tabs.List className={styles.stacks} aria-label="Days of last week">
          {days.map((day, index) => (
            <Tabs.Tab key={day.date.getTime()} value={index} className={styles.stack}>
              <span className={styles.heap}>
                {day.tasks
                  .toSorted((one, other) => Number(one.done) - Number(other.done))
                  .map((task) => (
                    <Pebble
                      key={task.start}
                      category={task.category}
                      size={Math.round(girth(task.planned) * 0.4)}
                      shape={task.start / 15}
                      state={task.done ? undefined : "planned"}
                      bare
                    />
                  ))}
              </span>
              <span>
                {weekday(day.date, "short")} <br />
                {day.date.getDate()}
              </span>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {days.map((day, index) => (
          <Tabs.Panel key={day.date.getTime()} value={index} className={styles.day}>
            <h3>{fullDate(day.date)}</h3>
            <p>
              {length(day.focused)} of {length(day.planned)}, {day.done} of {day.tasks.length}{" "}
              finished
            </p>
            <ul>
              {day.tasks.map((task) => (
                <li key={task.start}>
                  <Pebble
                    category={task.category}
                    size={26}
                    shape={task.start / 15}
                    state={task.done ? undefined : "planned"}
                  />
                  <span>
                    {task.title}
                    {!task.done && <Hidden>, not finished</Hidden>}
                  </span>
                  <small>{task.focused} min</small>
                </li>
              ))}
            </ul>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </section>
  )
}
