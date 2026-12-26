"use client"

import { Popover } from "@base-ui/react/popover"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import {
  IconBottle,
  IconCheck,
  IconCircles,
  IconConfetti,
  IconMoodSmile,
  IconPlant2,
  IconPlus,
  IconRipple,
  IconRun,
  IconSailboat,
  IconSend,
  IconSparkles,
  IconStack2,
} from "@tabler/icons-react"
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import {
  Digits,
  FastClock,
  type FormTarget,
  NoticeBar,
  PlacingBar,
  TaskForm,
} from "../../lib/parts"
import {
  byStart,
  type CategoryId,
  categoryName,
  clockTime,
  countdown,
  cx,
  HOURS,
  isScheduled,
  lengthText,
  progressOf,
  secondsLeft,
  spanText,
  summarize,
  type Task,
  TODAY,
  weekOf,
} from "../../lib/tide"
import { type Planner, prefersStill, usePlanner } from "../../lib/use-planner"
import { focusControl, type Tide, useTide } from "../../lib/use-tide"
import {
  isCovered,
  jarPlaces,
  pebbleHeight,
  pebbleSize,
  placeAt,
  restingPlaces,
  type Stream,
  STREAM_WIDTH,
  streamFor,
  streamPath,
  timeNear,
} from "./stream"

import styles from "./pebbles.module.css"

const ICONS = {
  deep: IconSparkles,
  admin: IconSend,
  people: IconMoodSmile,
  health: IconRun,
  home: IconPlant2,
} as const

const VIEWS = [
  { id: "pile", name: "Pile", Icon: IconCircles },
  { id: "stream", name: "Stream", Icon: IconRipple },
  { id: "jar", name: "Jar", Icon: IconBottle },
  { id: "week", name: "Week", Icon: IconStack2 },
] as const

type View = (typeof VIEWS)[number]["id"]

/** A spring that goes a little too far and settles. */
const SPRING =
  "linear(0, 0.34 12%, 0.86 26%, 1.09 37%, 1.12 43%, 1.04 56%, 0.98 68%, 0.99 80%, 1.004 90%, 1)"

/** No two pebbles are quite the same shape, but each keeps its own. */
const SHAPES = [
  "54% 46% 48% 52% / 56% 50% 50% 44%",
  "46% 54% 55% 45% / 48% 57% 43% 52%",
  "57% 43% 46% 54% / 50% 46% 54% 50%",
  "48% 52% 42% 58% / 55% 48% 52% 45%",
]
const shapeOf = (id: string) =>
  SHAPES[(Number(id.replace(/\D/g, "")) * 3 + id.length) % SHAPES.length]

function Stone({
  task,
  size = pebbleSize(task.minutes),
}: {
  readonly task: Task
  readonly size?: number
}) {
  const Icon = task.done ? IconCheck : ICONS[task.category]
  return (
    <span
      className={styles["stone"]}
      data-category={task.category}
      style={{ width: size, height: pebbleHeight(size), borderRadius: shapeOf(task.id) }}
      aria-hidden="true"
    >
      <Icon size={Math.max(14, Math.min(30, size * 0.42))} stroke={2.2} />
    </span>
  )
}

export function Pebbles({ fonts }: { readonly fonts: string }) {
  const tide = useTide()
  const [view, setView] = useState<View>("stream")
  const [way, setWay] = useState<"left" | "right">("right")
  const [form, setForm] = useState<FormTarget>(null)
  const [width, setWidth] = useState(430)
  const tray = useRef<HTMLElement>(null)
  const water = useRef<HTMLDivElement>(null)
  const rootClass = cx(fonts, styles["tokens"])
  const stream = streamFor(width)

  useLayoutEffect(() => {
    const element = water.current?.parentElement
    if (element === null || element === undefined) return
    const measure = () => {
      if (element.clientWidth > 0) setWidth(Math.min(760, element.clientWidth))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const show = (next: View) => {
    const order = VIEWS.map(({ id }) => id)
    setWay(order.indexOf(next) >= order.indexOf(view) ? "right" : "left")
    setView(next)
  }

  const timeAt = (x: number, y: number) => {
    if (water.current === null) return null
    const box = water.current.getBoundingClientRect()
    return timeNear(stream, x - box.left, y - box.top, 92)
  }

  const planner = usePlanner(tide, {
    list: tray,
    landing: { duration: 620, easing: SPRING },
    locate: ({ x, y }, task) => {
      const middle = timeAt(x, y)
      return middle === null ? null : middle - task.minutes / 2
    },
    onBegin: () => show("stream"),
  })

  const actions = { tide, planner, edit: (task: Task) => setForm({ task }), show, rootClass }
  const ghostTask = tide.tasks.find((task) => task.id === planner.ghost?.id)

  return (
    <div
      className={cx(rootClass, styles["root"])}
      style={{ "--tick": tide.tickLength } as CSSProperties}
    >
      <header className={styles["head"]}>
        <h1>
          {TODAY.weekday} {TODAY.date} {TODAY.month}
        </h1>
        <button type="button" className={styles["add"]} onClick={() => setForm({ task: null })}>
          <IconPlus size={20} stroke={2.6} aria-hidden="true" />
          Add a task
        </button>
      </header>
      <main className={styles["views"]} data-view={view} data-way={way}>
        <Tray {...actions} tray={tray} />
        <section className={cx(styles["panel"], styles["stream"])} aria-labelledby="pebble-stream">
          <h2 id="pebble-stream">Today’s stream</h2>
          <div className={styles["bed"]}>
            <Water {...actions} stream={stream} water={water} timeAt={timeAt} />
          </div>
          <PlacingBar
            planner={planner}
            styles={styles}
            words={{ earlier: "Upstream", later: "Downstream", confirm: "Drop it here" }}
          />
        </section>
        <Jar tide={tide} />
        <Week tide={tide} />
      </main>
      <nav className={styles["bar"]} aria-label="Views">
        {VIEWS.map(({ id, name, Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "true" : undefined}
            onClick={() => {
              show(id)
              window.scrollTo({ top: 0 })
            }}
          >
            <Icon size={22} stroke={2} aria-hidden="true" />
            {name}
          </button>
        ))}
      </nav>

      {planner.ghost !== null && ghostTask !== undefined && (
        <div
          ref={planner.ghostRef}
          className={styles["ghost"]}
          aria-hidden="true"
          style={{
            width: planner.ghost.width,
            transform: `translate3d(${planner.ghost.left}px, ${planner.ghost.top}px, 0)`,
          }}
        >
          <Stone task={ghostTask} />
        </div>
      )}
      <NoticeBar tide={tide} styles={styles} />
      <TaskForm
        tide={tide}
        target={form}
        onClose={() => setForm(null)}
        styles={styles}
        rootClass={rootClass}
        waiting="Leave it in the pile"
        categoryIcon={(category) => <Dot category={category} />}
        length={(minutes, onChange, labelId) => (
          <RadioGroup
            className={styles["sizes"]}
            aria-labelledby={labelId}
            value={minutes}
            onValueChange={(value: number) => onChange(value)}
          >
            {[...new Set([15, 30, 45, 60, 90, 120, minutes])]
              .toSorted((a, b) => a - b)
              .map((option) => (
                <Radio.Root key={option} value={option} className={styles["size"]}>
                  <span
                    className={styles["sizeStone"]}
                    aria-hidden="true"
                    style={{
                      width: pebbleSize(option) * 0.5,
                      height: pebbleSize(option) * 0.45,
                    }}
                  />
                  {lengthText(option)}
                </Radio.Root>
              ))}
          </RadioGroup>
        )}
      />
    </div>
  )
}

function Dot({ category }: { readonly category: CategoryId }) {
  const Icon = ICONS[category]
  return (
    <span className={styles["dot"]} data-category={category} aria-hidden="true">
      <Icon size={15} stroke={2.2} />
    </span>
  )
}

interface ActionProps {
  readonly tide: Tide
  readonly planner: Planner
  readonly edit: (task: Task) => void
  readonly show: (view: View) => void
  /** The vision's tokens and font, for the popover, which is portalled out of the root. */
  readonly rootClass: string
}

/** A pebble that can be dragged, and pressed for everything that can be done with its task. */
function Pebble({
  task,
  from,
  tide,
  planner,
  edit,
  show,
  rootClass,
  children,
}: ActionProps & {
  readonly task: Task
  readonly from: "list" | "timeline"
  readonly children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  // Placing and editing take the keyboard with them; otherwise it returns to the pebble.
  const leaving = useRef(false)
  const control = focusControl(tide, task)
  const act = (action: () => void, takesFocus = false) => {
    leaving.current = takesFocus
    setOpen(false)
    action()
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next && planner.placing !== null) return
        leaving.current = false
        setOpen(next)
        if (next) tide.select(task.id)
      }}
    >
      <Popover.Trigger
        className={cx(
          styles["pebble"],
          tide.timer?.taskId === task.id && styles["isActive"],
          task.done && styles["isDone"],
          planner.preview?.id === task.id && styles["isMoving"],
        )}
        data-task-button={task.id}
        onPointerDown={(event) => planner.grab(event, task, from)}
      >
        <Stone task={task} />
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} collisionPadding={12} className={styles["positioner"]}>
          <Popover.Popup
            className={cx(rootClass, styles["popover"])}
            finalFocus={() => !leaving.current}
          >
            <Popover.Title className={styles["popTitle"]}>{task.title}</Popover.Title>
            <Popover.Description className={styles["popText"]}>
              {task.start === null ? "In the pile" : spanText(task.start, task.minutes)},{" "}
              {categoryName(task.category)}, {lengthText(task.focused / 60)} focused of{" "}
              {lengthText(task.minutes)}
            </Popover.Description>
            <div className={styles["popButtons"]}>
              {!task.done && (
                <button
                  type="button"
                  className={styles["popMain"]}
                  onClick={() =>
                    act(() => {
                      control.press()
                      if (control.state === "idle" || control.state === "paused") show("jar")
                    })
                  }
                >
                  {control.label}
                </button>
              )}
              <button type="button" onClick={() => act(() => tide.toggleDone(task.id))}>
                {task.done ? "Reopen" : "Done"}
              </button>
              <button type="button" onClick={() => act(() => planner.place(task), true)}>
                {task.start === null ? "Set in stream" : "Move"}
              </button>
              {task.start !== null && (
                <button type="button" onClick={() => act(() => tide.unschedule(task.id), true)}>
                  To the pile
                </button>
              )}
              <button type="button" onClick={() => act(() => edit(task), true)}>
                Edit
              </button>
              <button type="button" onClick={() => act(() => tide.remove(task.id), true)}>
                Remove
              </button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** When a pebble leaves the pile the others roll into the space it left. */
const useShift = (list: RefObject<HTMLUListElement | null>) => {
  const spots = useRef(new Map<string, { x: number; y: number }>())
  useLayoutEffect(() => {
    const next = new Map<string, { x: number; y: number }>()
    for (const item of list.current?.children ?? []) {
      if (!(item instanceof HTMLElement) || item.offsetParent === null) continue
      const id = item.dataset["landing"] ?? ""
      const spot = { x: item.offsetLeft, y: item.offsetTop }
      const old = spots.current.get(id)
      next.set(id, spot)
      if (old === undefined || (old.x === spot.x && old.y === spot.y) || prefersStill()) continue
      item.animate(
        [{ translate: `${old.x - spot.x}px ${old.y - spot.y}px` }, { translate: "0 0" }],
        { duration: 560, easing: SPRING },
      )
    }
    if (next.size > 0) spots.current = next
  })
}

function Tray({
  tray,
  ...actions
}: ActionProps & { readonly tray: RefObject<HTMLElement | null> }) {
  const list = useRef<HTMLUListElement>(null)
  useShift(list)
  const waiting = actions.tide.tasks.filter((task) => task.start === null)
  return (
    <section
      ref={tray}
      className={cx(styles["panel"], styles["pile"])}
      aria-labelledby="pebble-pile"
    >
      <h2 id="pebble-pile">Waiting pile</h2>
      <p className={styles["small"]}>
        {waiting.length === 0
          ? "The pile is empty. Drag a pebble back here to take it out of the stream."
          : "Drag a pebble into the stream, or press it to set it down."}
      </p>
      <ul ref={list} className={styles["heap"]}>
        {waiting.map((task) => (
          <li key={task.id} data-landing={task.id}>
            <Pebble {...actions} task={task} from="list">
              <span className={styles["label"]}>
                <span className={styles["name"]}>{task.title}</span>
                <span className={styles["time"]}>
                  {lengthText(task.minutes)}
                  <span className="sr-only">
                    , {categoryName(task.category)}
                    {task.done && ", done"}
                  </span>
                </span>
              </span>
            </Pebble>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Water({
  stream,
  water,
  timeAt,
  ...actions
}: ActionProps & {
  readonly stream: Stream
  readonly water: RefObject<HTMLDivElement | null>
  readonly timeAt: (x: number, y: number) => number | null
}) {
  const { tide, planner } = actions
  const { preview, placing } = planner
  const slot = useRef<HTMLDivElement>(null)
  const previewTask = tide.tasks.find((task) => task.id === preview?.id)
  const scheduled = byStart(tide.tasks.filter(isScheduled))
  const places = restingPlaces(stream, scheduled)
  const path = streamPath(stream)
  const boat = placeAt(stream, tide.now)
  const target =
    preview === null || preview.start === null || previewTask === undefined
      ? null
      : {
          ...placeAt(stream, preview.start + previewTask.minutes / 2),
          size: pebbleSize(previewTask.minutes),
          start: preview.start,
        }

  const placingStart = placing?.start
  useEffect(() => {
    if (placingStart !== undefined)
      slot.current?.scrollIntoView({
        block: "nearest",
        behavior: prefersStill() ? "instant" : "smooth",
      })
  }, [placingStart])

  return (
    <div
      ref={water}
      className={styles["water"]}
      style={{ width: stream.width, height: stream.height }}
      onPointerUp={(event) => {
        const time = timeAt(event.clientX, event.clientY)
        if (placing !== null && time !== null) planner.pointAt(time - placing.task.minutes / 2)
      }}
    >
      <svg
        width={stream.width}
        height={stream.height}
        aria-hidden="true"
        className={styles["river"]}
      >
        <path d={path} stroke="#5f8fd0" strokeWidth={STREAM_WIDTH + 5} />
        <path d={path} stroke="#c9ebff" strokeWidth={STREAM_WIDTH} />
        <path
          d={streamPath(stream, tide.now)}
          stroke="#96d2fb"
          strokeWidth={STREAM_WIDTH}
          strokeLinecap="round"
        />
        <path d={path} className={styles["ripples"]} />
      </svg>
      <div aria-hidden="true">
        {HOURS.map((hour) => {
          const place = placeAt(stream, hour * 60)
          const away = STREAM_WIDTH / 2 + 15
          const left = place.x + place.bankX * away
          const top = place.y + place.bankY * away
          return (
            <span
              key={hour}
              className={styles["hour"]}
              hidden={isCovered(places, left, top)}
              style={{ left, top }}
            >
              {hour}
            </span>
          )
        })}
        <span
          className={styles["boatLine"]}
          style={{ transform: `translate(${boat.x}px, ${boat.y}px)` }}
        />
        <span
          className={cx(styles["boat"], tide.timer?.running === true && styles["isRunning"])}
          style={{ transform: `translate(${boat.x}px, ${boat.y}px)` }}
        >
          <span>
            <IconSailboat size={16} stroke={2.2} />
            {clockTime(tide.now)}
          </span>
        </span>
      </div>
      <ol aria-label="Scheduled tasks">
        {scheduled.map((task, index) => {
          const place = places[index]
          if (place === undefined) return null
          return (
            <li
              key={task.id}
              data-landing={task.id}
              data-label={place.over ? "over" : "under"}
              style={
                {
                  left: place.stone.left,
                  top: place.stone.top,
                  "--aside": `${place.aside}px`,
                } as CSSProperties
              }
            >
              <Pebble {...actions} task={task} from="timeline">
                <span className={styles["label"]}>
                  <span className={styles["name"]}>{task.title}</span>
                  <span className={styles["time"]}>
                    {spanText(task.start, task.minutes)}
                    <span className="sr-only">
                      , {lengthText(task.minutes)}, {categoryName(task.category)}
                      {task.done && ", done"}
                    </span>
                  </span>
                </span>
              </Pebble>
            </li>
          )
        })}
      </ol>
      {target !== null && (
        <div
          className={styles["slot"]}
          aria-hidden="true"
          style={{
            width: target.size + 8,
            height: target.size * 0.9 + 8,
            transform: `translate(${target.x}px, ${target.y}px) translate(-50%, -50%)`,
          }}
        >
          <span>{clockTime(target.start)}</span>
        </div>
      )}
      {/* The outline springs, so the view follows this instead: it is there at once. */}
      {placing !== null && target !== null && (
        <div
          ref={slot}
          className={styles["anchor"]}
          aria-hidden="true"
          style={{ left: target.x, top: target.y }}
        />
      )}
    </div>
  )
}

function Jar({ tide }: { readonly tide: Tide }) {
  const task = tide.focusTask
  const control = focusControl(tide, task)
  const progress = task === null ? 0 : progressOf(task)
  const places = jarPlaces(task?.minutes ?? 30)
  const settled = Math.floor(progress * places.length + 1e-6)
  const top = places.at(-1)
  const full = top === undefined ? 178 : 262 - top.y + top.radius + 8
  return (
    <section className={cx(styles["panel"], styles["jar"])} aria-labelledby="pebble-jar">
      <h2 id="pebble-jar">Focus jar</h2>
      <p className={styles["jarTask"]}>
        {task === null ? "Press a pebble to choose it" : task.title}
      </p>
      <svg
        viewBox="0 0 200 290"
        className={cx(styles["glass"], control.running && styles["isRunning"])}
        role="img"
        aria-label={
          task === null
            ? "An empty jar"
            : `Jar with ${settled} of ${places.length} pebbles settled, one for each five minutes of ${task.title}`
        }
      >
        <defs>
          <clipPath id="pebble-glass">
            <path d="M48 44C48 62 22 68 22 96V240C22 262 34 272 54 272H146C166 272 178 262 178 240V96C178 68 152 62 152 44Z" />
          </clipPath>
        </defs>
        <path
          d="M48 44C48 62 22 68 22 96V240C22 262 34 272 54 272H146C166 272 178 262 178 240V96C178 68 152 62 152 44Z"
          fill="#fbf7ff"
        />
        <g clipPath="url(#pebble-glass)">
          <g
            className={styles["level"]}
            style={{ transform: `translateY(${268 - progress * full}px)` }}
          >
            <path
              className={styles["slosh"]}
              d="M-100 4Q-75 -4 -50 4T0 4T50 4T100 4T150 4T200 4T250 4T300 4V300H-100Z"
              fill="#8fd0ff"
            />
          </g>
        </g>
        <g key={task?.id} data-category={task?.category} className={styles["jarStones"]}>
          {places.map((place, index) => (
            <ellipse
              key={index}
              cx={place.x}
              cy={place.y}
              rx={place.radius}
              ry={place.radius * 0.9}
              className={index < settled ? styles["settled"] : styles["awaited"]}
            />
          ))}
        </g>
        <path
          d="M48 44C48 62 22 68 22 96V240C22 262 34 272 54 272H146C166 272 178 262 178 240V96C178 68 152 62 152 44Z"
          className={styles["glassLine"]}
        />
        <path d="M38 104V214" className={styles["shine"]} />
        <rect x="38" y="18" width="124" height="26" rx="10" className={styles["lid"]} />
      </svg>
      <p role="timer" className={styles["numerals"]}>
        <Digits
          text={task === null ? "00:00" : countdown(secondsLeft(task))}
          className={styles["digits"]}
        />
      </p>
      <p className={styles["small"]}>
        {task === null
          ? "Nothing chosen yet"
          : `${lengthText(task.focused / 60)} in the jar, ${lengthText(task.minutes)} planned`}
      </p>
      <div className={styles["controls"]}>
        <button
          type="button"
          className={styles["primary"]}
          aria-disabled={task === null}
          onClick={control.press}
        >
          {control.label}
        </button>
        <button
          type="button"
          className={styles["second"]}
          aria-disabled={!control.active}
          onClick={() => control.active && tide.stop()}
        >
          Stop
        </button>
      </div>
      <FastClock tide={tide} styles={styles} />
    </section>
  )
}

function Week({ tide }: { readonly tide: Tide }) {
  const days = weekOf(tide.tasks).map((day) => ({ ...day, ...summarize(day.tasks) }))
  const [openId, setOpenId] = useState("tue")
  const [picked, setPicked] = useState(false)
  const all = summarize(days.flatMap((day) => day.tasks))
  const open = days.find((day) => day.id === openId)
  return (
    <section className={cx(styles["panel"], styles["week"])} aria-labelledby="pebble-week">
      <h2 id="pebble-week">Past week</h2>
      <p className={styles["small"]}>
        {all.done} of {all.total} pebbles finished. {lengthText(all.focused)} focused of{" "}
        {lengthText(all.planned)} planned.
      </p>
      <ul className={styles["stacks"]}>
        {days.map((day) => (
          <li key={day.id}>
            <button
              type="button"
              aria-pressed={day.id === openId}
              onClick={() => {
                setOpenId(day.id)
                setPicked(true)
              }}
            >
              <span className={cx(styles["stack"], picked && styles["hops"])} aria-hidden="true">
                {day.tasks
                  .toSorted((a, b) => Number(b.done) - Number(a.done) || b.minutes - a.minutes)
                  .map((task, index) => (
                    <span
                      key={task.id}
                      className={task.done ? styles["finished"] : styles["planned"]}
                      data-category={task.category}
                      style={{
                        width: `${Math.min(100, 56 + task.minutes * 0.36)}%`,
                        borderRadius: shapeOf(task.id),
                        animationDelay: `${index * 45}ms`,
                      }}
                    />
                  ))}
              </span>
              <span className={styles["stackDay"]}>
                {day.weekday.slice(0, 3)}
                <span className="sr-only">
                  , {day.done} of {day.total} finished
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open !== undefined && (
        <div className={styles["dayCard"]}>
          <h3>
            {open.weekday} {open.date}
            {open.done === open.total && <IconConfetti size={20} stroke={2} aria-hidden="true" />}
          </h3>
          <dl>
            <div>
              <dt>Finished</dt>
              <dd>
                {open.done} of {open.total}
              </dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{lengthText(open.focused)}</dd>
            </div>
            <div>
              <dt>Planned</dt>
              <dd>{lengthText(open.planned)}</dd>
            </div>
          </dl>
          <span className={styles["dayBar"]} aria-hidden="true">
            <span style={{ transform: `scaleX(${open.share})` }} />
          </span>
          <ul className={styles["dayTasks"]}>
            {open.tasks.map((task) => (
              <li key={task.id}>
                <Dot category={task.category} />
                <span>{task.title}</span>
                <span className={styles["small"]}>{task.done ? "Done" : "Left over"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
