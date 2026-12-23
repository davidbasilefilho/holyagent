"use client"

import { Popover } from "@base-ui/react/popover"
import { Switch } from "@base-ui/react/switch"
import {
  IconArrowBackUp,
  IconArrowsMove,
  IconBottle,
  IconCalendarWeek,
  IconCheck,
  IconMinus,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRipple,
  IconStack2,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import { cx, Digits, Group } from "../../tide/bits"
import {
  CATEGORIES,
  type CategoryId,
  datePartsOf,
  DAY_START,
  lastWeek,
  type PastDay,
  type Task,
  weekTotals,
} from "../../tide/data"
import { type Editor, TaskEditor, useEditor } from "../../tide/editor"
import { CategoryIcon } from "../../tide/icons"
import {
  agendaOf,
  leftOf,
  lengthOf,
  type Scheduled,
  shareOf,
  spanOf,
  timeOf,
  timerOf,
} from "../../tide/time"
import { useDrag } from "../../tide/use-drag"
import {
  afterPopup,
  placingSlider,
  prefersStill,
  type Tide,
  useTide,
  useToday,
} from "../../tide/use-tide"
import {
  bendAt,
  blobOf,
  GRAINS,
  grainsOf,
  HOUR,
  JAR,
  LENGTH,
  PAD,
  sizeOf,
  streamPath,
  yOf,
} from "./shapes"

import s from "./pebbles.module.css"

type View = "pile" | "stream" | "jar" | "week"
type Grab = ReturnType<typeof useDrag>["grab"]

const SPRING = "cubic-bezier(0.3, 1.5, 0.55, 1)"
const HOURS = Array.from({ length: 19 }, (_, index) => 6 + index)
const LABEL = 46
const STREAM = streamPath()
/** The top of the water in the jar, wider than the jar so it can slosh. */
const WAVE = `M-110 ${JAR.top} q 27.5 -9 55 0 t 55 0 t 55 0 t 55 0 t 55 0 t 55 0 t 55 0 t 55 0 V 560 H-110 Z`

const mark = (category: CategoryId) => (
  <span className={s.dab} data-category={category}>
    <CategoryIcon category={category} size={16} />
  </span>
)

/** The stone itself: as big as the task is long, with the water up to what was focused. */
function Stone({ task, size }: { readonly task: Task; readonly size: number }) {
  return (
    <span
      className={s.stone}
      data-category={task.category}
      style={{ width: size * 1.06, height: size * 0.95, borderRadius: blobOf(task.id) }}
    >
      {task.focused > 0 && !task.done && (
        <span className={s.stoneWater} style={{ transform: `scaleY(${shareOf(task)})` }} />
      )}
      {task.done ? (
        <IconCheck size={Math.max(18, size * 0.36)} stroke={2.75} aria-label="Done:" />
      ) : (
        <CategoryIcon category={task.category} size={Math.max(18, size * 0.32)} />
      )}
    </span>
  )
}

/** A pebble that can be picked up, or chosen for a small card of things to do with it. */
function Pebble({
  task,
  tide,
  editor,
  grab,
  container,
  className,
  style,
  grip,
  onPlace,
  onFocus,
  children,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly editor: Editor
  readonly grab: Grab
  readonly container: RefObject<HTMLElement | null>
  readonly className: string
  readonly style?: React.CSSProperties
  /** Whether a finger drags it at once; in the stream a finger scrolls instead. */
  readonly grip: boolean
  readonly onPlace: (id: string) => void
  readonly onFocus: (id: string) => void
  readonly children: ReactNode
}) {
  return (
    <Popover.Root>
      <Popover.Trigger
        className={className}
        style={style}
        data-task={task.id}
        {...(grip ? { "data-grip": "" } : {})}
        {...grab(task)}
      >
        {children}
      </Popover.Trigger>
      <Popover.Portal container={container}>
        <Popover.Positioner className={s.popupLayer} sideOffset={6} collisionPadding={10}>
          <Popover.Popup className={s.popup} finalFocus={afterPopup}>
            <Popover.Title className={s.popupTitle}>{task.title}</Popover.Title>
            <Popover.Description className={s.popupNote}>
              {CATEGORIES[task.category]},{" "}
              {task.start === null ? lengthOf(task.minutes) : spanOf(task.start, task.minutes)}
            </Popover.Description>
            <Popover.Close onClick={() => onFocus(task.id)}>
              <IconPlayerPlayFilled size={18} aria-hidden="true" /> Start focus
            </Popover.Close>
            <Popover.Close onClick={() => onPlace(task.id)}>
              <IconArrowsMove size={18} aria-hidden="true" />{" "}
              {task.start === null ? "Put in the stream" : "Move"}
            </Popover.Close>
            <Popover.Close onClick={() => tide.complete(task.id, !task.done)}>
              <IconCheck size={18} aria-hidden="true" /> {task.done ? "Reopen" : "Mark done"}
            </Popover.Close>
            <Popover.Close onClick={() => editor.show(task)}>
              <IconPencil size={18} aria-hidden="true" /> Edit
            </Popover.Close>
            {task.start !== null && (
              <Popover.Close onClick={() => tide.shelve(task.id)}>
                <IconArrowBackUp size={18} aria-hidden="true" /> Back to the pile
              </Popover.Close>
            )}
            <Popover.Close onClick={() => tide.remove(task.id)}>
              <IconTrash size={18} aria-hidden="true" /> Remove
            </Popover.Close>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Lets the pebbles that stay behind roll to their new places when one leaves or joins the pile. */
const useShift = (list: RefObject<HTMLElement | null>, order: string) => {
  const places = useRef(new Map<string, DOMRect>())
  useLayoutEffect(() => {
    const next = new Map<string, DOMRect>()
    for (const item of list.current?.querySelectorAll<HTMLElement>("[data-shift]") ?? []) {
      const id = item.dataset["shift"] ?? ""
      const to = item.getBoundingClientRect()
      const from = places.current.get(id)
      next.set(id, to)
      if (from === undefined || from.width === 0 || to.width === 0 || prefersStill()) continue
      const x = from.left - to.left
      const y = from.top - to.top
      if (x === 0 && y === 0) continue
      item.animate([{ translate: `${x}px ${y}px` }, { translate: "0 0" }], {
        duration: 520,
        easing: SPRING,
      })
    }
    places.current = next
  }, [list, order])
}

/** The labels of the stream keep clear of each other: each moves down past the one before. */
const labelShifts = (agenda: ReadonlyArray<Scheduled>) => {
  let free = 0
  return agenda.map((task) => {
    const top = yOf(task.start + task.minutes / 2) - LABEL / 2
    const placed = Math.max(top, free)
    free = placed + LABEL + 3
    return placed - top
  })
}

function Jar({ task, running }: { readonly task: Task | undefined; readonly running: boolean }) {
  const share = task === undefined ? 0 : shareOf(task)
  const grains = grainsOf(GRAINS)
  const settled = Math.floor(share * grains.length + 0.001)
  const depth = JAR.bottom - JAR.top
  const level = {
    transform: `translateY(${share === 0 ? depth + 26 : (1 - share * 0.96) * depth}px)`,
  }
  return (
    <svg
      className={s.jar}
      viewBox="0 0 220 300"
      aria-hidden="true"
      data-running={running}
      data-category={task?.category}
    >
      <defs>
        <clipPath id="jar-inside">
          <path d="M22 84 Q22 62 44 60 H176 Q198 62 198 84 V252 Q198 284 166 284 H54 Q22 284 22 252 Z" />
        </clipPath>
      </defs>
      <path
        className={s.glass}
        d="M18 84 Q18 58 46 54 V34 H174 V54 Q202 58 202 84 V252 Q202 288 166 288 H54 Q18 288 18 252 Z"
      />
      <g clipPath="url(#jar-inside)">
        <g className={s.water} style={level}>
          <path className={s.waterBack} d={WAVE} />
        </g>
        {grains.map(({ x, y, tilt }, index) => (
          <g
            // The place of a small pebble in the pile is its identity.
            // oxlint-disable-next-line react/no-array-index-key
            key={`${task?.id}-${index}`}
            transform={`translate(${x} ${y}) rotate(${tilt})`}
          >
            <ellipse className={s.grainPlan} rx="19" ry="16" />
            {index < settled && <ellipse className={s.grain} rx="20" ry="17" />}
          </g>
        ))}
        <g className={s.water} style={level}>
          <path className={s.waterFront} d={WAVE} />
        </g>
      </g>
      <path className={s.shine} d="M34 92 V232" />
      <rect className={s.lid} x="38" y="12" width="144" height="26" rx="13" />
    </svg>
  )
}

function JarPanel({ task, tide }: { readonly task: Task | undefined; readonly tide: Tide }) {
  const active = task !== undefined && tide.session?.id === task.id
  const running = active && tide.session?.running === true
  const left = task === undefined ? 0 : leftOf(task)
  return (
    <section className={s.jarPanel} aria-labelledby="jar-title" data-panel="jar">
      <h2 id="jar-title">{task?.title ?? "The jar"}</h2>
      <Jar task={task} running={running} />
      {task === undefined ? (
        <p>Choose a pebble and start its focus. It settles in here.</p>
      ) : (
        <>
          <div className={s.timer} role="timer" aria-label="Time left">
            <Digits value={timerOf(left)} />
          </div>
          <p className={s.timerNote}>
            {left === 0
              ? "The jar is full"
              : `left, ${lengthOf(Math.floor(task.focused / 60))} in the jar`}
          </p>
          <div className={s.jarButtons}>
            {left === 0 ? (
              <>
                <button
                  type="button"
                  className={s.primary}
                  onClick={() => tide.complete(task.id, !task.done)}
                >
                  <IconCheck size={20} aria-hidden="true" /> {task.done ? "Reopen" : "Mark done"}
                </button>
                <button type="button" className={s.plain} onClick={() => tide.extend(task.id)}>
                  <IconPlus size={18} aria-hidden="true" /> 15 min
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={s.primary}
                  onClick={() => (running ? tide.pause() : tide.start(task.id))}
                >
                  {running ? (
                    <IconPlayerPauseFilled size={18} aria-hidden="true" />
                  ) : (
                    <IconPlayerPlayFilled size={18} aria-hidden="true" />
                  )}
                  {running ? "Pause" : active ? "Resume" : "Start focus"}
                </button>
                {active && (
                  <button type="button" className={s.plain} onClick={tide.stop}>
                    <IconPlayerStopFilled size={16} aria-hidden="true" /> Stop
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}
      <label htmlFor="speed" className={s.speed}>
        <Switch.Root
          id="speed"
          checked={tide.fast}
          onCheckedChange={tide.setFast}
          className={s.toggle}
        >
          <Switch.Thumb className={s.thumb} />
        </Switch.Root>
        Time runs 60× faster
      </label>
    </section>
  )
}

const littleOf = (minutes: number) => Math.round(10 + Math.sqrt(minutes) * 1.75)

function Stack({ day, index }: { readonly day: PastDay; readonly index: number }) {
  const sorted = day.tasks.toSorted(
    (a, b) => Number(b.done) - Number(a.done) || b.minutes - a.minutes,
  )
  return (
    <div className={s.stack}>
      {sorted.map((task, place) => {
        const size = littleOf(task.minutes)
        return (
          <span
            key={task.title}
            className={cx(s.little, !task.done && s.littlePlan)}
            data-category={task.category}
            style={{
              width: size * 1.14,
              height: size * 0.86,
              borderRadius: blobOf(task.title),
              animationDelay: `${index * 45 + place * 60}ms`,
            }}
          />
        )
      })}
    </div>
  )
}

function WeekPanel({ today }: { readonly today: string }) {
  const days = lastWeek(today)
  const totals = weekTotals(days)
  return (
    <section className={s.weekPanel} aria-labelledby="week-title" data-panel="week">
      <h2 id="week-title">Last week</h2>
      <p className={s.weekLead}>
        <strong>{lengthOf(totals.focused)}</strong> focused of {lengthOf(totals.planned)} planned
      </p>
      <div className={s.stacks} aria-hidden="true">
        {days.map((day, index) => (
          <Stack key={day.date.weekday} day={day} index={index} />
        ))}
      </div>
      <div className={s.stackDays} aria-hidden="true">
        {days.map((day) => (
          <span key={day.date.weekday}>{day.date.weekday.slice(0, 2)}</span>
        ))}
      </div>
      <p className={s.weekNote}>
        A pebble for each of the {totals.done} tasks you finished, an outline for the{" "}
        {totals.tasks - totals.done} still open.
      </p>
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
          {days.map((day) => (
            <tr key={day.date.weekday}>
              <th scope="row">
                {day.date.weekday.slice(0, 3)} {day.date.day}
              </th>
              <td>{timeOf(day.focused).replace(/^0/, "")}</td>
              <td>{timeOf(day.planned).replace(/^0/, "")}</td>
              <td>
                {day.done}/{day.tasks.length}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

const PHONE = "(max-width: 719px)"
const watch = (query: string) => (onChange: () => void) => {
  const list = matchMedia(query)
  list.addEventListener("change", onChange)
  return () => list.removeEventListener("change", onChange)
}
const watchPhone = watch(PHONE)
const isPhone = () => matchMedia(PHONE).matches

export function Pebbles({ builtOn }: { readonly builtOn: string }) {
  const tide = useTide({ pool: "the pile" })
  const today = useToday(builtOn)
  const date = datePartsOf(today)
  const editor = useEditor()
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const water = useRef<HTMLDivElement>(null)
  const pile = useRef<HTMLUListElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const phone = useSyncExternalStore(watchPhone, isPhone, () => false)
  const [view, setView] = useState<View>("stream")

  const { tasks, placing, placingTask, notice } = tide
  const agenda = agendaOf(tasks)
  const waiting = tasks.filter(({ start }) => start === null)
  const nowMinutes = tide.now / 60
  const jarTask =
    tide.sessionTask ??
    agenda.find(({ start, minutes, done }) => !done && start + minutes > nowMinutes)
  const shifts = labelShifts(agenda)
  useShift(pile, waiting.map(({ id }) => id).join())

  const drag = useDrag({
    tide,
    scroller,
    hold: { x: 0, y: 0 },
    settle: { duration: 560, easing: SPRING },
    locate: (x, y, task) => {
      const box = scroller.current?.getBoundingClientRect()
      const page = water.current?.getBoundingClientRect()
      if (box === undefined || page === undefined || box.width === 0) return null
      if (x < box.left || x > box.right || y < box.top - 20 || y > box.bottom + 20) return null
      return DAY_START + ((y - page.top - PAD) / HOUR) * 60 - task.minutes / 2
    },
    onPickUp: () => {
      if (isPhone()) setView("stream")
    },
  })

  // The page opens on the present moment.
  useLayoutEffect(() => {
    const box = scroller.current
    box?.scrollTo({ top: yOf(10 * 60 + 24) - box.clientHeight * 0.36, behavior: "instant" })
  }, [])

  const byKeys = placing?.by === "keys"
  const placingStart = placing?.start ?? null
  useEffect(() => {
    if (byKeys) ghost.current?.focus({ preventScroll: true })
  }, [byKeys])
  useEffect(() => {
    const box = scroller.current
    if (!byKeys || placingStart === null || box === null) return
    box.scrollTo({ top: yOf(placingStart) - box.clientHeight * 0.36, behavior: "instant" })
  }, [byKeys, placingStart])

  const place = (id: string) => {
    if (isPhone()) setView("stream")
    tide.pickUp(id, "keys")
  }
  const focus = (id: string) => {
    tide.start(id)
    setView("jar")
  }

  // Beside the stream, which a tablet always shows, there is room for one more view.
  const shown = !phone && view === "stream" ? "jar" : view
  const choices: ReadonlyArray<{ readonly id: View; readonly label: string; icon: ReactNode }> = [
    { id: "pile", label: "Pile", icon: <IconStack2 size={22} aria-hidden="true" /> },
    { id: "stream", label: "Stream", icon: <IconRipple size={22} aria-hidden="true" /> },
    { id: "jar", label: "Jar", icon: <IconBottle size={22} aria-hidden="true" /> },
    { id: "week", label: "Week", icon: <IconCalendarWeek size={22} aria-hidden="true" /> },
  ]

  return (
    <div ref={root} className={s.root}>
      <main className={s.page} data-view={view}>
        <header className={s.head}>
          <h1>
            {date.weekday} {date.day} {date.month}
          </h1>
          <button type="button" className={s.primary} onClick={() => editor.show()}>
            <IconPlus size={20} stroke={2.5} aria-hidden="true" /> Add a pebble
          </button>
        </header>

        <section className={s.tray} aria-labelledby="pile-title" data-pool="" data-panel="pile">
          <h2 id="pile-title">The pile</h2>
          <p>
            {waiting.length === 0
              ? "All in the stream. Drag a pebble here to take it out."
              : "Drag a pebble to its hour in the stream."}
          </p>
          <ul ref={pile}>
            {waiting.map((task) => (
              <li key={task.id} data-shift={task.id}>
                <Pebble
                  task={task}
                  tide={tide}
                  editor={editor}
                  grab={drag.grab}
                  container={root}
                  className={cx(s.waiting, drag.held?.id === task.id && s.lifted)}
                  grip
                  onPlace={place}
                  onFocus={focus}
                >
                  <Stone task={task} size={sizeOf(task.minutes)} />
                  <span className={s.tag}>
                    <span className={cx(s.tagTitle, task.done && s.struck)}>{task.title}</span>
                    <span>{lengthOf(task.minutes)}</span>
                  </span>
                </Pebble>
              </li>
            ))}
          </ul>
        </section>

        <section className={s.stream} aria-label="The stream of the day" data-panel="stream">
          <div className={s.scroller} ref={scroller}>
            <div className={s.bed} ref={water} style={{ height: LENGTH }}>
              <svg
                className={s.river}
                viewBox={`0 0 100 ${LENGTH}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path className={s.bank} d={STREAM} />
                <path className={s.flow} d={STREAM} />
                <path className={s.ripple} d={STREAM} />
              </svg>
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  className={s.hour}
                  style={{ top: yOf(hour * 60), right: `${100 - bendAt(hour * 60)}%` }}
                >
                  {hour}
                </span>
              ))}
              <div
                className={s.now}
                style={{
                  transform: `translateY(${yOf(nowMinutes)}px)`,
                  width: `${bendAt(nowMinutes)}%`,
                }}
                aria-hidden="true"
              >
                <span>{timeOf(nowMinutes)}</span>
              </div>
              <ol>
                {agenda.map((task, index) => {
                  const size = sizeOf(task.minutes)
                  const middle = task.start + task.minutes / 2
                  return (
                    <li key={task.id}>
                      <Pebble
                        task={task}
                        tide={tide}
                        editor={editor}
                        grab={drag.grab}
                        container={root}
                        className={cx(
                          s.resting,
                          placing?.id === task.id && s.lifted,
                          tide.session?.id === task.id && tide.session.running && s.bobbing,
                        )}
                        style={{
                          top: yOf(middle),
                          left: `calc(${bendAt(middle)}% - ${size * 0.53}px)`,
                        }}
                        grip={false}
                        onPlace={place}
                        onFocus={focus}
                      >
                        <Stone task={task} size={size} />
                        <span
                          className={s.tag}
                          style={{ transform: `translateY(${shifts[index] ?? 0}px)` }}
                        >
                          <span className={cx(s.tagTitle, task.done && s.struck)}>
                            {task.title}
                          </span>
                          <span>{spanOf(task.start, task.minutes)}</span>
                        </span>
                      </Pebble>
                    </li>
                  )
                })}
              </ol>
              {placing !== null && placingTask !== undefined && placing.start !== null && (
                <div
                  className={s.landing}
                  style={{
                    top: yOf(placing.start + placingTask.minutes / 2),
                    left: `calc(${bendAt(placing.start + placingTask.minutes / 2)}% - ${sizeOf(placingTask.minutes) * 0.53}px)`,
                  }}
                >
                  <div
                    ref={ghost}
                    className={s.ghost}
                    style={{
                      width: sizeOf(placingTask.minutes) * 1.06,
                      height: sizeOf(placingTask.minutes) * 0.95,
                      borderRadius: blobOf(placingTask.id),
                    }}
                    {...(byKeys
                      ? { ...placingSlider(tide, "vertical"), "data-grip": "" }
                      : { "aria-hidden": true })}
                    {...drag.grab({ ...placingTask, start: placing.start })}
                  />
                </div>
              )}
            </div>
          </div>
          {byKeys && placingTask !== undefined && placing.start !== null && (
            <Group className={s.landingCard} label="Move the pebble">
              <p>
                {placingTask.title} <strong>{spanOf(placing.start, placingTask.minutes)}</strong>
              </p>
              <div>
                <button type="button" aria-label="Earlier" onClick={() => tide.nudge(-15)}>
                  <IconMinus size={18} aria-hidden="true" />
                </button>
                <button type="button" aria-label="Later" onClick={() => tide.nudge(15)}>
                  <IconPlus size={18} aria-hidden="true" />
                </button>
                <button type="button" aria-label="Cancel the move" onClick={tide.letGo}>
                  <IconX size={18} aria-hidden="true" />
                </button>
                <button type="button" className={s.drop} onClick={tide.land}>
                  Drop here
                </button>
              </div>
            </Group>
          )}
        </section>

        <JarPanel task={jarTask} tide={tide} />
        <WeekPanel today={today} />

        <nav className={s.bar} aria-label="Views">
          {choices.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              className={id === "stream" ? s.phoneOnly : undefined}
              aria-current={shown === id ? "page" : undefined}
              onClick={() => setView(id)}
            >
              {icon}
              {label}
            </button>
          ))}
        </nav>
      </main>

      <div className={s.notice} data-shown={notice !== null}>
        <p>
          <output>{notice?.text}</output>
        </p>
        {notice?.removed !== undefined && (
          <button type="button" data-undo="" onClick={tide.restore}>
            Undo
          </button>
        )}
      </div>

      {drag.held !== null && placingTask !== undefined && (
        <div ref={drag.copy} className={s.copy} aria-hidden="true">
          <Stone task={placingTask} size={sizeOf(placingTask.minutes)} />
          {placing?.start != null && <span className={s.tag}>{timeOf(placing.start)}</span>}
        </div>
      )}

      <TaskEditor
        tide={tide}
        editor={editor}
        container={root}
        className={s.editor}
        backdropClassName={s.backdrop}
        popupClassName={s.selectLayer}
        mark={mark}
        unscheduled="In the pile"
      />
    </div>
  )
}
