"use client"

import "@fontsource-variable/fredoka"
import { Button } from "@base-ui/react/button"
import { Popover } from "@base-ui/react/popover"
import {
  IconArrowBackUp,
  IconBottle,
  IconCalendarWeek,
  IconCheck,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRipple,
  IconStack2,
  IconTrash,
} from "@tabler/icons-react"
import {
  type CSSProperties,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import {
  BEST_DAY,
  CATEGORIES,
  type CategoryId,
  DAYS,
  SLOT,
  type Task,
  TODAY,
  WEEK_LABEL,
  WEEK_TOTALS,
} from "../../tide/data"
import { CategoryIcon } from "../../tide/icons"
import { Announcer, FastSwitch, Hidden, Now, Placer, WithToasts } from "../../tide/parts"
import type { ScheduledTask } from "../../tide/planner"
import { type Editing, TaskDialog } from "../../tide/task-dialog"
import { clock, countdown, figures, length, span } from "../../tide/time"
import {
  isSeen,
  isStill,
  minuteAt,
  type Placing,
  SHELF,
  useLanding,
  usePlacement,
} from "../../tide/use-placement"
import { mainControl, type Planner, progress, remaining, usePlanner } from "../../tide/use-planner"
import {
  bankAt,
  cardSide,
  currentLine,
  HEIGHT,
  HOUR,
  MARKS,
  markSide,
  middleAt,
  waterShape,
  widthOf,
  yAt,
} from "./stream"

import styles from "./vision.module.css"

const vars = (values: Readonly<Record<`--${string}`, string | number>>) => values as CSSProperties

type Pane = "pile" | "stream" | "jar" | "week"

const PANES = [
  { id: "pile", label: "Pile", Icon: IconStack2 },
  { id: "stream", label: "Stream", Icon: IconRipple },
  { id: "jar", label: "Jar", Icon: IconBottle },
  { id: "week", label: "Week", Icon: IconCalendarWeek },
] as const

/** The pebble a small panel of actions is open for, and where. */
interface Held {
  readonly id: string
  readonly anchor: Element
}

/** Vision 5, Pebbles and Jar. */
export function Vision() {
  return (
    <WithToasts look={styles}>
      <Pebbles />
    </WithToasts>
  )
}

function Pebbles() {
  const planner = usePlanner()
  const [pane, setPane] = useState<Pane>("stream")
  const [editing, setEditing] = useState<Editing>(null)
  const [held, setHeld] = useState<Held | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const { totals } = planner

  const placing = usePlacement({
    planner,
    rule: "nearest",
    scroller: () => scroller.current,
    onBegin: () => {
      setHeld(null)
      setPane("stream")
    },
    locate: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const water = scroller.current?.firstElementChild?.getBoundingClientRect()
      if (box === undefined || water === undefined || water.height === 0) return null
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
      return minuteAt((y - water.top) / water.height)
    },
  })

  const hold = (task: Task, anchor: Element) => {
    planner.select(task.id)
    setHeld({ id: task.id, anchor })
  }

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <div>
          <h1>
            {TODAY.weekday} {TODAY.day} {TODAY.month}
          </h1>
          <p>
            {length(totals.focused)} of {length(totals.planned)} focused, {totals.done} of{" "}
            {totals.count} done
          </p>
        </div>
        <button type="button" className={styles.add} onClick={() => setEditing({ task: null })}>
          <IconPlus size={20} stroke={2.5} aria-hidden="true" /> Add task
        </button>
      </header>

      <main className={styles.views}>
        <div
          className={styles.slider}
          style={vars({ "--at": PANES.findIndex(({ id }) => id === pane) })}
        >
          <Pile planner={planner} placing={placing} active={pane === "pile"} hold={hold} />
          <Stream
            planner={planner}
            placing={placing}
            active={pane === "stream"}
            scroller={scroller}
            hold={hold}
          />
          <Jar planner={planner} active={pane === "jar"} />
          <Week active={pane === "week"} />
        </div>
      </main>

      <nav className={styles.tabs} aria-label="Views">
        {PANES.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={pane === id ? "page" : undefined}
            onClick={() => setPane(id)}
          >
            <Icon size={24} aria-hidden="true" />
            <span>
              {label}
              {id === "jar" && planner.timer !== null && (
                <> {countdown(remaining(planner.focusTask))}</>
              )}
            </span>
          </button>
        ))}
      </nav>

      <Handful
        planner={planner}
        placing={placing}
        held={held}
        onEdit={(task) => setEditing({ task })}
        onClose={() => setHeld(null)}
      />
      {placing.carried !== null && (
        <div ref={placing.ghostRef} className={styles.ghost} aria-hidden="true">
          <Pebble
            category={placing.carried.category}
            width={widthOf(placing.carried.duration)}
            height={Math.round(widthOf(placing.carried.duration) * 0.76)}
          />
        </div>
      )}
      <TaskDialog
        planner={planner}
        editing={editing}
        look={styles}
        mark={(category) => <Pebble category={category} width={30} height={24} />}
        onClose={() => setEditing(null)}
      />
      <Announcer planner={planner} />
    </div>
  )
}

/** A pebble: its size is the length of its task, its candy fill and its icon the category. */
function Pebble({
  category,
  width,
  height,
  fill = 0,
  done = false,
}: {
  readonly category: CategoryId
  readonly width: number
  readonly height: number
  readonly fill?: number
  readonly done?: boolean
}) {
  const icon = Math.min(30, Math.max(14, Math.round(height * 0.42)))
  return (
    <span
      className={styles.pebble}
      data-category={category}
      style={{ width, height, ...vars({ "--fill": fill }) }}
    >
      {done ? (
        <IconCheck size={icon} stroke={3} aria-hidden="true" />
      ) : (
        <CategoryIcon category={category} size={icon} stroke={2.2} />
      )}
    </span>
  )
}

const SPRING = "cubic-bezier(0.34, 1.5, 0.5, 1)"

/** Lets the pebbles of a list roll to their new places when one leaves or arrives. */
function useShift(list: RefObject<HTMLElement | null>, order: string) {
  const places = useRef(new Map<string, { readonly x: number; readonly y: number }>())
  useLayoutEffect(() => {
    const before = places.current
    const after = new Map<string, { readonly x: number; readonly y: number }>()
    for (const child of list.current?.children ?? []) {
      if (!(child instanceof HTMLElement)) continue
      const id = child.dataset["id"] ?? ""
      const place = { x: child.offsetLeft, y: child.offsetTop }
      after.set(id, place)
      const old = before.get(id)
      if (old === undefined || (old.x === place.x && old.y === place.y) || isStill()) continue
      child.animate(
        [{ translate: `${old.x - place.x}px ${old.y - place.y}px` }, { translate: "0 0" }],
        { duration: 520, easing: SPRING },
      )
    }
    places.current = after
  }, [list, order])
}

interface PaneProps {
  readonly planner: Planner
  readonly placing: Placing
  readonly active: boolean
  readonly hold: (task: Task, anchor: Element) => void
}

function Pile({ planner, placing, active, hold }: PaneProps) {
  const list = useRef<HTMLUListElement>(null)
  useShift(list, planner.waiting.map(({ id }) => id).join())
  return (
    <section
      className={styles.pile}
      aria-labelledby="pile-title"
      data-active={active || undefined}
      data-target={placing.placement?.overShelf || undefined}
      {...SHELF}
    >
      <h2 id="pile-title">Pile</h2>
      {planner.waiting.length === 0 ? (
        <p className={styles.empty}>All the pebbles are in the stream.</p>
      ) : (
        <ul ref={list}>
          {planner.waiting.map((task) => {
            // A little smaller than in the stream, so that the whole pile fits its tray.
            const width = Math.round(widthOf(task.duration) * 0.76)
            return (
              <li key={task.id} data-id={task.id}>
                <button
                  type="button"
                  className={styles.loose}
                  data-task={task.id}
                  data-carried={placing.placement?.task.id === task.id || undefined}
                  data-done={task.done || undefined}
                  aria-haspopup="dialog"
                  onPointerDown={(event) => placing.grab(event, task)}
                  onClick={(event) => hold(task, event.currentTarget)}
                >
                  <Pebble
                    category={task.category}
                    width={width}
                    height={Math.round(width * 0.76)}
                    done={task.done}
                  />
                  <span className={styles.name}>{task.title}</span>
                  <span className={styles.small}>{length(task.duration)}</span>
                  <Hidden>
                    , {CATEGORIES[task.category]}
                    {task.done ? ", done" : ""}
                  </Hidden>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** Brings a minute of the day to the upper third of the stream. */
const wade = (area: HTMLElement | null, minutes: number, behavior: ScrollBehavior) =>
  area?.scrollTo({
    top: yAt(minutes) - area.clientHeight * 0.3,
    behavior: isStill() ? "instant" : behavior,
  })

const WATER = waterShape(0)
const SHALLOWS = waterShape(2.5)
const CURRENTS = [-9, 1, 10].map(currentLine)

function Stream({
  planner,
  placing,
  active,
  scroller,
  hold,
}: PaneProps & { readonly scroller: RefObject<HTMLDivElement | null> }) {
  const { preview } = placing
  const { minute, agenda, selected } = planner
  const opened = useRef(minute)

  useEffect(() => {
    wade(scroller.current, opened.current, "instant")
  }, [scroller])

  const followed = preview?.via === "keys" ? preview.start : null
  useEffect(() => {
    if (followed !== null) wade(scroller.current, followed, "smooth")
  }, [followed, scroller])

  // A pebble that is set down out of sight, from the dialog say, is followed there.
  const from = selected?.start ?? null
  const to = from === null || selected === undefined ? null : from + selected.duration
  useEffect(() => {
    const area = scroller.current
    if (area === null || from === null || to === null) return
    if (!isSeen(yAt(from), yAt(to), area.scrollTop, area.clientHeight)) wade(area, from, "smooth")
  }, [from, to, scroller])

  const nowSide = markSide(planner.now / 60, agenda)
  return (
    <section
      className={styles.stream}
      aria-labelledby="stream-title"
      data-active={active || undefined}
    >
      <div className={styles.streamHead}>
        <h2 id="stream-title">Stream</h2>
        <button type="button" onClick={() => wade(scroller.current, minute, "smooth")}>
          Go to {clock(minute)}
        </button>
      </div>
      <div ref={scroller} className={styles.scroller}>
        <div className={styles.water} onPointerDown={placing.pick}>
          <svg
            viewBox={`0 0 100 ${HEIGHT}`}
            preserveAspectRatio="none"
            className={styles.bed}
            aria-hidden="true"
          >
            <path className={styles.shallows} d={SHALLOWS} />
            <path className={styles.deep} d={WATER} />
            {CURRENTS.map((d) => (
              <path key={d.slice(0, 12)} className={styles.current} d={d} />
            ))}
          </svg>
          {MARKS.filter((hour) => Math.abs(hour - planner.now / 60) > 14).map((hour) => {
            const side = markSide(hour, agenda)
            return (
              <span
                key={hour}
                className={styles.mark}
                data-side={side}
                style={{
                  top: yAt(hour),
                  [side === "left" ? "right" : "left"]: `${bankAt(hour, side)}%`,
                }}
              >
                {clock(hour)}
              </span>
            )
          })}
          <ol>
            {agenda.map((task, index) => (
              <Resting
                key={task.id}
                task={task}
                order={index}
                planner={planner}
                placing={placing}
                hold={hold}
              />
            ))}
          </ol>
          {preview !== null && (
            <div
              className={styles.preview}
              data-blocked={preview.blocker !== null || undefined}
              data-short={preview.task.duration < 30 || undefined}
              style={{
                top: yAt(preview.start) + 2,
                left: `${middleAt(preview.start + preview.task.duration / 2)}%`,
                width: widthOf(preview.task.duration),
                height: (preview.task.duration / 60) * HOUR - 4,
              }}
              aria-hidden="true"
            >
              <span>{preview.blocker === null ? clock(preview.start) : "No room"}</span>
            </div>
          )}
          <div
            className={styles.now}
            data-side={nowSide}
            style={{
              top: yAt(planner.now / 60),
              [nowSide === "left" ? "right" : "left"]: `${bankAt(planner.now / 60, nowSide)}%`,
            }}
          >
            <Hidden>Now</Hidden>
            <Now planner={planner} />
          </div>
        </div>
      </div>
      <Placer placing={placing} look={styles} />
    </section>
  )
}

function Resting({
  task,
  order,
  planner,
  placing,
  hold,
}: {
  readonly task: ScheduledTask
  readonly order: number
  readonly planner: Planner
  readonly placing: Placing
  readonly hold: (task: Task, anchor: Element) => void
}) {
  const element = useRef<HTMLSpanElement>(null)
  useLanding(element, task.id, task.start, placing.landing, { duration: 560, easing: SPRING })
  const side = cardSide(task)
  const width = widthOf(task.duration)
  const height = (task.duration / 60) * HOUR
  const middle = middleAt(task.start + task.duration / 2)
  return (
    <li
      className={styles.resting}
      data-carried={placing.placement?.task.id === task.id || undefined}
      data-live={(planner.running && planner.timer?.taskId === task.id) || undefined}
      style={{ top: yAt(task.start), height, ...vars({ "--order": order }) }}
    >
      <button
        type="button"
        data-task={task.id}
        aria-haspopup="dialog"
        aria-pressed={planner.selected?.id === task.id}
        onPointerDown={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          placing.grab(event, task, ((event.clientY - box.top) / box.height) * task.duration)
        }}
        onClick={(event) =>
          hold(task, event.currentTarget.querySelector("[data-stone]") ?? event.currentTarget)
        }
      >
        <span
          ref={element}
          className={styles.stone}
          data-stone=""
          style={{ left: `calc(${middle}% - ${width / 2}px)` }}
        >
          <Pebble
            category={task.category}
            width={width}
            height={height - 4}
            fill={progress(task)}
            done={task.done}
          />
        </span>
        <span
          className={styles.card}
          data-side={side}
          data-short={task.duration < 30 || undefined}
          style={
            side === "right"
              ? { left: `calc(${middle}% + ${width / 2 + 8}px)`, right: 4 }
              : { right: `calc(${100 - middle}% + ${width / 2 + 8}px)`, left: 4 }
          }
        >
          <span>
            <span className={styles.name}>{task.title}</span>
            <span className={styles.small}>
              {task.duration < 30 ? clock(task.start) : span(task.start, task.duration)}
            </span>
            <Hidden>
              , {CATEGORIES[task.category]}
              {task.done ? ", done" : ""}
            </Hidden>
          </span>
        </span>
      </button>
    </li>
  )
}

/** What can be done with a pebble, in a small panel beside it. */
function Handful({
  planner,
  placing,
  held,
  onEdit,
  onClose,
}: {
  readonly planner: Planner
  readonly placing: Placing
  readonly held: Held | null
  readonly onEdit: (task: Task) => void
  readonly onClose: () => void
}) {
  const [last, setLast] = useState(held)
  if (held !== null && held !== last) setLast(held)
  const task = planner.tasks.find(({ id }) => id === last?.id)

  /** Closes the panel first, so that focus is free to go where the action takes it. */
  const then = (act: () => void) => () => {
    onClose()
    requestAnimationFrame(act)
  }

  return (
    <Popover.Root open={held !== null} onOpenChange={(open) => !open && onClose()}>
      <Popover.Portal>
        <Popover.Positioner
          anchor={last?.anchor ?? null}
          side="bottom"
          sideOffset={8}
          collisionPadding={12}
          className={styles.handPlace}
        >
          {task !== undefined && (
            <Popover.Popup className={styles.hand}>
              <Popover.Title className={styles.handTitle}>{task.title}</Popover.Title>
              <Popover.Description className={styles.handText}>
                {CATEGORIES[task.category]},{" "}
                {task.start === null ? length(task.duration) : span(task.start, task.duration)}
              </Popover.Description>
              <button
                type="button"
                className={styles.primary}
                onClick={then(() => planner.focus(task))}
              >
                <IconPlayerPlayFilled size={18} aria-hidden="true" /> Focus in the jar
              </button>
              <div className={styles.handActions}>
                <button type="button" onClick={then(() => planner.toggleDone(task))}>
                  <IconCheck size={18} aria-hidden="true" /> {task.done ? "Reopen" : "Done"}
                </button>
                <button type="button" onClick={then(() => placing.begin(task))}>
                  <IconRipple size={18} aria-hidden="true" />{" "}
                  {task.start === null ? "Set down" : "Move"}
                </button>
                <button type="button" onClick={then(() => onEdit(task))}>
                  <IconPencil size={18} aria-hidden="true" /> Edit
                </button>
                <button type="button" onClick={then(() => planner.remove(task))}>
                  <IconTrash size={18} aria-hidden="true" /> Remove
                </button>
                {task.start !== null && (
                  <button type="button" onClick={then(() => planner.unschedule(task))}>
                    <IconArrowBackUp size={18} aria-hidden="true" /> Back to the pile
                  </button>
                )}
              </div>
            </Popover.Popup>
          )}
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

const JAR = { width: 200, height: 236, left: 22, right: 178, top: 52, bottom: 222 } as const
const GLASS =
  "M58 24v10C58 46 20 50 20 80v122c0 16 10 24 26 24h108c16 0 26-8 26-24V80c0-30-38-34-38-46V24"
const PER_ROW = 4

/** Where the pebble of a quarter of an hour comes to rest: in rows from the bottom of the jar. */
const restAt = (index: number) => {
  const row = Math.floor(index / PER_ROW)
  return {
    x: 46 + (index % PER_ROW) * 35 + (row % 2) * 3 - 1.5,
    y: JAR.bottom - 15 - row * 27,
  }
}

function Jar({ planner, active }: { readonly planner: Planner; readonly active: boolean }) {
  const { focusTask, timer, running } = planner
  const main = mainControl(planner)
  const share = progress(focusTask)
  const count = focusTask === undefined ? 0 : focusTask.duration / SLOT
  const settled = focusTask === undefined ? 0 : Math.floor(focusTask.focused / 60 / SLOT)
  const surface = JAR.bottom - share * (JAR.bottom - JAR.top)
  return (
    <section
      className={styles.jar}
      aria-labelledby="jar-title"
      data-active={active || undefined}
      data-running={running || undefined}
    >
      <h2 id="jar-title">Jar</h2>
      <svg
        viewBox={`0 0 ${JAR.width} ${JAR.height}`}
        className={styles.glass}
        data-category={focusTask?.category}
        aria-hidden="true"
      >
        <clipPath id="jar-inside">
          <path d={`${GLASS}Z`} />
        </clipPath>
        <path className={styles.inside} d={`${GLASS}Z`} />
        <g clipPath="url(#jar-inside)">
          <g className={styles.level} style={{ transform: `translateY(${surface}px)` }}>
            <path
              className={styles.waveBack}
              d="M-100 0q25-9 50 0t50 0 50 0 50 0 50 0 50 0 50 0 50 0V240H-100Z"
            />
            <path
              className={styles.waveFront}
              d="M-100 2q25 8 50 0t50 0 50 0 50 0 50 0 50 0 50 0 50 0V240H-100Z"
            />
          </g>
        </g>
        {Array.from({ length: count }, (_, index) => {
          const rest = restAt(index)
          const place =
            index < settled
              ? rest
              : index === settled && share > 0
                ? { x: 100, y: Math.min(rest.y, surface - 3) }
                : { x: 100, y: 8 }
          return (
            <g key={index}>
              <ellipse className={styles.hollow} cx={rest.x} cy={rest.y} rx={15} ry={11.5} />
              <g
                className={styles.quarter}
                data-in={index < settled || (index === settled && share > 0) || undefined}
                style={{ transform: `translate(${place.x}px, ${place.y}px)` }}
              >
                <ellipse
                  className={styles.quarterStone}
                  data-afloat={index === settled || undefined}
                  rx={15}
                  ry={11.5}
                />
              </g>
            </g>
          )
        })}
        <path className={styles.rim} d={GLASS} />
        <rect className={styles.lip} x={50} y={10} width={100} height={16} rx={8} />
      </svg>
      <div className={styles.timer} role="timer" aria-label="Time remaining">
        {countdown(remaining(focusTask))}
      </div>
      <p className={styles.timed}>{focusTask?.title ?? "Pick a pebble first"}</p>
      <p className={styles.small}>
        {focusTask === undefined
          ? "Its quarters will settle here."
          : `${settled} of ${count} quarters settled`}
      </p>
      <div className={styles.controls}>
        <Button
          className={styles.primary}
          focusableWhenDisabled
          disabled={main.disabled}
          onClick={main.run}
        >
          {main.kind === "pause" ? (
            <IconPlayerPauseFilled size={18} aria-hidden="true" />
          ) : main.kind === "done" ? (
            <IconCheck size={18} stroke={3} aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled size={18} aria-hidden="true" />
          )}
          {main.label}
        </Button>
        {timer?.status === "finished" && focusTask !== undefined ? (
          <Button className={styles.second} onClick={() => planner.extend(focusTask)}>
            Add 15 min
          </Button>
        ) : (
          <Button
            className={styles.second}
            focusableWhenDisabled
            disabled={timer === null}
            onClick={planner.stop}
          >
            <IconPlayerStopFilled size={16} aria-hidden="true" /> Stop
          </Button>
        )}
      </div>
      <FastSwitch planner={planner} look={styles} />
    </section>
  )
}

function Week({ active }: { readonly active: boolean }) {
  return (
    <section className={styles.week} aria-labelledby="week-title" data-active={active || undefined}>
      <h2 id="week-title">
        Last week <span>{WEEK_LABEL}</span>
      </h2>
      <div className={styles.stacks} aria-hidden="true">
        {DAYS.map((day, column) => (
          <div key={day.short}>
            <span className={styles.dayName}>{day.short}</span>
            {day.tasks.map((task, index) => (
              <span
                key={task.start}
                className={styles.pastPebble}
                data-category={task.category}
                data-missed={!task.done || undefined}
                style={{
                  height: 20 + (task.planned - 30) / 6,
                  ...vars({ "--order": column + index * 2 }),
                }}
              >
                <CategoryIcon category={task.category} size={13} stroke={2.4} />
              </span>
            ))}
          </div>
        ))}
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Focused</th>
            <th scope="col">Planned</th>
            <th scope="col">Done</th>
          </tr>
        </thead>
        <tbody>
          {DAYS.map(({ short, weekday, totals }) => (
            <tr key={short}>
              <th scope="row">
                <abbr title={weekday}>{short}</abbr>
              </th>
              <td>{figures(totals.focused)}</td>
              <td>{figures(totals.planned)}</td>
              <td>
                {totals.done}/{totals.count}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={styles.sum}>
        {WEEK_TOTALS.done} of {WEEK_TOTALS.count} pebbles finished and {length(WEEK_TOTALS.focused)}{" "}
        focused. A dashed outline was planned but not finished. {BEST_DAY.weekday} was the fullest
        day.
      </p>
    </section>
  )
}
