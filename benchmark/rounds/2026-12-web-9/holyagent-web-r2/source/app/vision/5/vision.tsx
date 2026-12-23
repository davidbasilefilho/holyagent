"use client"

import { Tabs } from "@base-ui/react/tabs"
import {
  IconArrowsMoveVertical,
  IconBasket,
  IconBottle,
  IconCheck,
  IconCurrentLocation,
  IconPencil,
  IconPlus,
  IconRipple,
  IconStack2,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { CategoryIcon } from "../../tide/category-icon"
import {
  type Category,
  CATEGORY_NAME,
  dateParts,
  DAY_END,
  DAY_START,
  type PastDay,
  pastWeek,
  STEP,
  type Task,
  weekSummary,
} from "../../tide/data"
import { TaskEditor } from "../../tide/editor"
import {
  Announcer,
  FastClock,
  Ghost,
  PlaceBar,
  TideProvider,
  TimerControls,
  useToday,
  useView,
} from "../../tide/parts"
import { clock, HOURS, progress, range, remaining, span, timer } from "../../tide/time"
import { reducedMotion, type Tide, useTide } from "../../tide/use-tide"
import { round } from "./fonts"

import s from "./pebbles.module.css"

const THEME = `${round.variable} ${s.theme}`
const SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)"

// The stream winds in a drawing of its own: `HOUR` pixels to the hour, `BANK` from its middle to
// either bank.
const HOUR = 88
const BANK = 52
const STREAM_WIDTH = 180
const heightAt = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR
const middleAt = (minutes: number) =>
  STREAM_WIDTH / 2 + 34 * Math.sin(((minutes - DAY_START) / 290) * 2 * Math.PI + 0.6)

const streamPath = (from: number, to: number) => {
  const points: Array<string> = []
  for (let minutes = from; minutes < to; minutes += 10)
    points.push(`${middleAt(minutes).toFixed(1)} ${heightAt(minutes).toFixed(1)}`)
  points.push(`${middleAt(to).toFixed(1)} ${heightAt(to).toFixed(1)}`)
  return `M${points.join("L")}`
}
const WHOLE_STREAM = streamPath(DAY_START - 60, DAY_END + 60)

/** A pebble covers as much ground as its task takes time. */
const pebbleSize = (minutes: number) => Math.round(Math.max(38, Math.sqrt(minutes) * 8.6))

function Pebble({
  category,
  size,
  seed,
  done = false,
  children,
}: {
  readonly category: Category
  readonly size: number
  readonly seed: number
  readonly done?: boolean
  readonly children?: ReactNode
}) {
  return (
    <span
      className={s.pebble}
      data-category={category}
      data-shape={seed % 4}
      data-done={done ? "" : undefined}
      style={{ width: size, height: size * 0.92 }}
    >
      {children ??
        (done ? (
          <IconCheck size={20} stroke={3} aria-hidden="true" />
        ) : (
          <CategoryIcon category={category} size={size < 46 ? 18 : 22} stroke={2.25} />
        ))}
    </span>
  )
}

/** Vision 5: the day as pebbles in a stream, and a jar that fills with water. */
export function PebblesAndJar({ built }: { readonly built: string }) {
  return (
    <TideProvider theme={THEME} classes={{ viewport: s.toasts, toast: s.toast }}>
      <Page built={built} />
    </TideProvider>
  )
}

const VIEWS = ["stream", "pile", "jar", "week"] as const
type View = (typeof VIEWS)[number]

function Page({ built }: { readonly built: string }) {
  const today = useToday(built)
  const { weekday, day, month } = dateParts(today)
  const [view, show] = useView(VIEWS, "stream")
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLElement>(null)

  const tide = useTide({
    overlap: "slide",
    scroller: () => scroller.current,
    shelf: () => tray.current,
    minutesAt: (x, y) => {
      const view_ = scroller.current?.getBoundingClientRect()
      const box = track.current?.getBoundingClientRect()
      if (view_ === undefined || box === undefined) return null
      const inside = x >= view_.left && x <= view_.right && y >= view_.top && y <= view_.bottom
      return inside ? DAY_START + ((y - box.top) / HOUR) * 60 : null
    },
    onPick: () => {
      show("stream")
      scroller.current?.scrollIntoView({ block: "nearest" })
    },
    land: (element, from) => {
      element.animate(
        [{ transform: `translate(${from.x}px, ${from.y}px)` }, { transform: "none" }],
        {
          duration: 560,
          easing: SPRING,
        },
      )
    },
  })
  const { totals } = tide

  const tabs = [
    { key: "pile", label: "Pile", Icon: IconBasket },
    { key: "stream", label: "Stream", Icon: IconRipple },
    { key: "jar", label: "Jar", Icon: IconBottle },
    { key: "week", label: "Week", Icon: IconStack2 },
  ] as const

  return (
    <div
      className={`${THEME} ${s.page}`}
      style={{ "--tick": tide.fast ? "100ms" : "1s" } as CSSProperties}
    >
      <Announcer tide={tide} />
      <header className={s.header}>
        <h1>
          {weekday} {day} {month}
        </h1>
        <p>
          {totals.done} of {totals.tasks} done, {span(totals.focused)} focused
        </p>
        <button type="button" className={s.primary} onClick={tide.add}>
          <IconPlus size={20} stroke={2.5} aria-hidden="true" />
          Add a task
        </button>
      </header>

      <div className={s.window}>
        <main className={s.views} data-view={view}>
          <Tray tide={tide} tray={tray} />
          <Stream tide={tide} scroller={scroller} track={track} />
          <JarPanel tide={tide} />
          <Week today={today} />
        </main>
      </div>

      <nav className={s.tabs} aria-label="Views">
        {tabs.map(({ key, label, Icon }) => (
          <button key={key} type="button" aria-current={view === key} onClick={() => show(key)}>
            <Icon size={24} stroke={2} aria-hidden="true" />
            {label}
            {key === "jar" && tide.timer !== null && tide.current !== undefined ? (
              <span>{timer(Math.abs(remaining(tide.current)))}</span>
            ) : null}
          </button>
        ))}
      </nav>

      <Picked tide={tide} view={view} show={show} />
      <PlaceBar
        tide={tide}
        placeLabel="Set it down"
        classes={{
          bar: s.placeBar,
          time: s.placeTime,
          slider: s.slider,
          button: s.soft,
          primary: s.primary,
        }}
      />
      <Ghost tide={tide} className={s.ghost}>
        {(task) => (
          <Pebble category={task.category} size={pebbleSize(task.minutes)} seed={task.code} />
        )}
      </Ghost>
      <TaskEditor
        tide={tide}
        theme={THEME}
        length="choices"
        mark={(category) => <CategoryIcon category={category} size={20} stroke={2.25} />}
        lengthMark={(minutes) => (
          <span
            className={s.sizeDot}
            style={{ width: pebbleSize(minutes) / 3, height: pebbleSize(minutes) / 3.2 }}
            aria-hidden="true"
          />
        )}
        classes={{
          backdrop: s.backdrop,
          popup: s.dialog,
          field: s.field,
          input: s.input,
          choices: s.choices,
          choice: s.choice,
          stepper: undefined,
          trigger: s.input,
          list: s.list,
          option: s.option,
          error: s.error,
          actions: s.dialogActions,
          secondary: s.soft,
          primary: s.primary,
        }}
      />
    </div>
  )
}

/** Lets the pebbles that stay in a list roll to their new places when others leave or join. */
const useShift = (list: RefObject<HTMLElement | null>, key: string) => {
  const places = useRef(new Map<string, { readonly x: number; readonly y: number }>())
  useLayoutEffect(() => {
    const before = places.current
    const after = new Map<string, { readonly x: number; readonly y: number }>()
    const calm = reducedMotion()
    for (const item of list.current?.querySelectorAll<HTMLElement>("[data-item]") ?? []) {
      const id = item.dataset["item"] ?? ""
      const place = { x: item.offsetLeft, y: item.offsetTop }
      const old = before.get(id)
      after.set(id, place)
      if (calm || old === undefined || (old.x === place.x && old.y === place.y)) continue
      item.animate(
        [
          { transform: `translate(${old.x - place.x}px, ${old.y - place.y}px)` },
          { transform: "none" },
        ],
        { duration: 520, easing: SPRING },
      )
    }
    places.current = after
  }, [list, key])
}

function Tray({
  tide,
  tray,
}: {
  readonly tide: Tide
  readonly tray: RefObject<HTMLElement | null>
}) {
  const { waiting } = tide
  const list = useRef<HTMLUListElement>(null)
  useShift(list, waiting.map((task) => task.id).join())
  return (
    <section
      className={s.tray}
      ref={tray}
      data-view="pile"
      data-over={tide.placing?.shelving === true ? "" : undefined}
      aria-labelledby="pile"
    >
      <h2 id="pile" tabIndex={-1} data-focus-fallback="">
        The pile
      </h2>
      {waiting.length === 0 ? (
        <p>Every pebble is in the stream.</p>
      ) : (
        <p>Drag a pebble into the stream, or pick one.</p>
      )}
      <ul ref={list}>
        {waiting.map((task) => (
          <li key={task.id} data-item={task.id}>
            <button
              type="button"
              className={s.trayPebble}
              data-task={task.id}
              data-done={task.done ? "" : undefined}
              data-selected={tide.selected?.id === task.id ? "" : undefined}
              onClick={() => tide.select(task.id)}
              {...tide.draggable(task)}
            >
              <span className={s.traySeat}>
                <Pebble
                  category={task.category}
                  size={pebbleSize(task.minutes)}
                  seed={task.code}
                  done={task.done}
                />
              </span>
              <span className={s.trayTitle}>{task.title}</span>
              <span className={s.trayTime}>
                <span className="sr-only">{CATEGORY_NAME[task.category]}, </span>
                {span(task.minutes)}
                {task.done ? <span className="sr-only">, done</span> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Stream({
  tide,
  scroller,
  track,
}: {
  readonly tide: Tide
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly track: RefObject<HTMLDivElement | null>
}) {
  const { scheduled, placing, placingTask, now } = tide
  const minute = now / 60
  const marker = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const view = scroller.current
    view?.scrollTo({ top: (marker.current?.offsetTop ?? 0) - view.clientHeight * 0.36 })
  }, [scroller])

  return (
    <section className={s.stream} data-view="stream" aria-labelledby="stream">
      <header>
        <h2 id="stream" tabIndex={-1} data-focus-fallback="">
          The stream
        </h2>
        <button
          type="button"
          className={s.soft}
          onClick={() => {
            const view = scroller.current
            view?.scrollTo({
              top: (marker.current?.offsetTop ?? 0) - view.clientHeight * 0.36,
              behavior: reducedMotion() ? "auto" : "smooth",
            })
          }}
        >
          <IconCurrentLocation size={20} stroke={2.25} aria-hidden="true" />
          Now
        </button>
      </header>
      <div className={s.scroller} ref={scroller}>
        <div
          className={s.track}
          ref={track}
          style={{ height: heightAt(DAY_END), "--stream": `${STREAM_WIDTH}px` } as CSSProperties}
        >
          <svg
            className={s.water}
            width={STREAM_WIDTH}
            height={heightAt(DAY_END)}
            aria-hidden="true"
          >
            <path className={s.shore} d={WHOLE_STREAM} strokeWidth={BANK * 2 + 10} />
            <path className={s.flow} d={WHOLE_STREAM} strokeWidth={BANK * 2} />
            {tide.sessions.map((session) => (
              <path
                key={`${session.taskId}-${session.from}`}
                className={s.deep}
                d={streamPath(session.from / 60, session.to / 60)}
                strokeWidth={BANK * 2}
              />
            ))}
            <path className={s.ripple} d={WHOLE_STREAM} />
          </svg>
          <ol className={s.hours} aria-hidden="true">
            {HOURS.map((hour) => (
              <li key={hour} style={{ top: heightAt(hour), left: middleAt(hour) - BANK - 8 }}>
                {hour / 60}
              </li>
            ))}
          </ol>
          <div
            ref={marker}
            className={s.now}
            style={{ top: heightAt(minute), left: middleAt(minute) }}
            aria-hidden="true"
          >
            <span>{clock(minute)}</span>
          </div>
          <ol className={s.bed}>
            {scheduled.map((task, index) => {
              const size = pebbleSize(task.minutes)
              const lean = Math.min(18, Math.max(0, BANK - size / 2)) * (index % 2 === 0 ? -1 : 1)
              const bank = middleAt(task.start + Math.min(30, task.minutes) / 2)
              return (
                <li
                  key={`${task.id}-${task.start}`}
                  style={
                    {
                      top: heightAt(task.start),
                      "--middle": `${bank + lean - size / 2}px`,
                      "--bank": `${bank + BANK + 12}px`,
                    } as CSSProperties
                  }
                >
                  <button
                    type="button"
                    className={s.stone}
                    data-task={task.id}
                    data-block={task.id}
                    data-done={task.done ? "" : undefined}
                    data-active={tide.timer?.id === task.id ? "" : undefined}
                    data-selected={tide.selected?.id === task.id ? "" : undefined}
                    data-size={task.minutes < 30 ? "s" : task.minutes < 45 ? "m" : "l"}
                    onClick={() => tide.select(task.id)}
                    {...tide.draggable(task)}
                  >
                    <Pebble
                      category={task.category}
                      size={size}
                      seed={task.code}
                      done={task.done}
                    />
                    <span className={s.label}>
                      <span>{task.title}</span>
                      <span>
                        <span className="sr-only">, {CATEGORY_NAME[task.category]}, </span>
                        {task.minutes < 30 ? clock(task.start) : range(task.start, task.minutes)}
                        {task.done ? <span className="sr-only">, done</span> : null}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
          {placing !== null && placing.start !== null && placingTask !== undefined ? (
            <div
              className={s.preview}
              data-preview=""
              style={{
                top: heightAt(placing.start),
                left: middleAt(placing.start) - pebbleSize(placingTask.minutes) / 2,
                width: pebbleSize(placingTask.minutes),
                height: pebbleSize(placingTask.minutes) * 0.92,
              }}
              aria-hidden="true"
            >
              <span>{range(placing.start, placingTask.minutes)}</span>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  )
}

/** What can be done with the pebble that was picked, in a card that floats over the page. */
function Picked({
  tide,
  view,
  show,
}: {
  readonly tide: Tide
  readonly view: View
  readonly show: (view: View) => void
}) {
  const { selected } = tide
  // The card keeps its words while it leaves.
  const [last, setLast] = useState(selected)
  if (selected !== undefined && selected !== last) setLast(selected)
  const open = selected !== undefined && tide.placing === null
  const task = selected ?? last
  if (task === undefined) return null
  return (
    <section
      className={s.picked}
      data-open={open ? "" : undefined}
      data-view={view}
      aria-label="Picked pebble"
    >
      <header>
        <h2>{task.title}</h2>
        <button
          type="button"
          className={s.close}
          aria-label="Put the card away"
          onClick={() => {
            tide.select(null)
            document.querySelector<HTMLElement>(`[data-task="${task.id}"]`)?.focus()
          }}
        >
          <IconX size={20} stroke={2.5} aria-hidden="true" />
        </button>
      </header>
      <div>
        <button type="button" onClick={() => tide.complete(task.id, !task.done)}>
          <IconCheck size={20} stroke={2.5} aria-hidden="true" />
          {task.done ? "Reopen" : "Done"}
        </button>
        <button
          type="button"
          onClick={() => {
            tide.start(task.id)
            show("jar")
          }}
        >
          <IconBottle size={20} stroke={2.25} aria-hidden="true" />
          Focus
        </button>
        <button type="button" onClick={() => tide.pick(task.id)}>
          <IconArrowsMoveVertical size={20} stroke={2.25} aria-hidden="true" />
          {task.start === null ? "Set down" : "Move"}
        </button>
        {task.start === null ? null : (
          <button type="button" onClick={() => tide.unschedule(task.id)}>
            <IconBasket size={20} stroke={2.25} aria-hidden="true" />
            To pile
          </button>
        )}
        <button type="button" onClick={() => tide.edit(task.id)}>
          <IconPencil size={20} stroke={2.25} aria-hidden="true" />
          Edit
        </button>
        <button type="button" onClick={() => tide.remove(task.id)}>
          <IconTrash size={20} stroke={2.25} aria-hidden="true" />
          Remove
        </button>
      </div>
    </section>
  )
}

// Where the pebbles of a task come to rest in the jar, from the bottom up.
const REST = [4, 3, 4, 3, 2].flatMap((count, row) =>
  Array.from({ length: count }, (_, index) => ({
    x: 100 + (index - (count - 1) / 2) * 38 + (row % 2) * 3,
    y: 224 - row * 31,
  })),
)

function JarPanel({ tide }: { readonly tide: Tide }) {
  const { current } = tide
  return (
    <section className={s.jar} data-view="jar" aria-labelledby="jar">
      <header>
        <h2 id="jar">The jar</h2>
        <FastClock tide={tide} className={s.fast} />
      </header>
      {current === undefined ? (
        <p>Nothing to focus on. Add a task and the jar fills again.</p>
      ) : (
        <Jar tide={tide} task={current} />
      )}
    </section>
  )
}

function Jar({ tide, task }: { readonly tide: Tide; readonly task: Task }) {
  const left = remaining(task)
  const running = tide.running && tide.timer?.id === task.id
  const pieces = REST.slice(0, task.minutes / STEP)
  // The water starts at the bottom of the glass and is at its neck when the plan is done.
  const level = 246 - progress(task) * 186
  return (
    <>
      <svg className={s.glass} viewBox="0 0 200 262" aria-hidden="true">
        <clipPath id="glass">
          <path d="M46 30V44C46 54 18 58 18 84V222C18 240 28 250 46 250H154C172 250 182 240 182 222V84C182 58 154 54 154 44V30Z" />
        </clipPath>
        <g clipPath="url(#glass)">
          <rect className={s.air} width="200" height="262" />
          <g
            className={s.rise}
            style={{ transform: `translateY(${level}px)` }}
            data-running={running ? "" : undefined}
          >
            <path
              className={s.slosh}
              d="M-200 0Q-175 -7 -150 0T-100 0T-50 0T0 0T50 0T100 0T150 0T200 0T250 0T300 0T350 0T400 0V260H-200Z"
            />
          </g>
          <g key={task.id}>
            {pieces.map(({ x, y }, index) => (
              <g
                key={`${x}-${y}`}
                className={s.piece}
                data-category={task.category}
                style={{ animationDelay: `${index * 55}ms` }}
              >
                <ellipse
                  cx={x}
                  cy={y}
                  rx={19.5}
                  ry={16.5}
                  transform={`rotate(${((index * 37) % 24) - 12} ${x} ${y})`}
                />
              </g>
            ))}
          </g>
          <g className={s.rise} style={{ transform: `translateY(${level}px)` }}>
            <rect className={s.veil} x="-10" width="220" height="260" />
          </g>
        </g>
        <path
          className={s.rim}
          d="M46 30V44C46 54 18 58 18 84V222C18 240 28 250 46 250H154C172 250 182 240 182 222V84C182 58 154 54 154 44V30"
        />
        <rect className={s.lid} x="38" y="12" width="124" height="20" rx="10" />
        <path className={s.shine} d="M34 92V190" />
      </svg>
      <p className={s.time} role="timer" aria-label={left < 0 ? "Time over" : "Time left"}>
        {left < 0 ? "+" : ""}
        {timer(Math.abs(left))}
      </p>
      <p className={s.jarTask}>{task.title}</p>
      <p className={s.jarNote}>
        {span(task.focused / 60)} of {span(task.minutes)}
      </p>
      <div className={s.controls}>
        <TimerControls tide={tide} task={task} main={s.primary} stop={s.soft} startLabel="Start" />
      </div>
    </>
  )
}

function Stack({ day }: { readonly day: PastDay }) {
  return (
    <span className={s.stack} aria-hidden="true">
      {day.tasks
        .toSorted((a, b) => Number(b.done) - Number(a.done) || b.minutes - a.minutes)
        .map((task, index) => (
          <span
            key={task.title}
            className={s.stacked}
            data-category={task.category}
            data-missed={task.done ? undefined : ""}
            style={{
              width: Math.min(34, 12 + Math.sqrt(task.minutes) * 1.75),
              height: 9 + Math.sqrt(task.minutes) * 1.15,
              animationDelay: `${index * 50}ms`,
            }}
          />
        ))}
    </span>
  )
}

function Week({ today }: { readonly today: string }) {
  const days = pastWeek(today)
  const week = weekSummary(days)
  return (
    <section className={s.week} data-view="week" aria-labelledby="week">
      <h2 id="week">Last week</h2>
      <p>
        {span(week.focused)} focused of {span(week.planned)} planned. {week.done} of {week.tasks}{" "}
        pebbles landed.
      </p>
      <Tabs.Root defaultValue={week.best?.key}>
        <Tabs.List className={s.stacks} aria-label="Days">
          {days.map((day) => (
            <Tabs.Tab key={day.key} value={day.key} className={s.dayTab}>
              <Stack day={day} />
              {day.short}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {days.map((day) => (
          <Tabs.Panel key={day.key} value={day.key} className={s.dayPanel}>
            <h3>
              {day.weekday} {day.date}
            </h3>
            <p>
              {span(day.focused)} of {span(day.planned)}
            </p>
            <span className={s.dayMeter} aria-hidden="true">
              <span style={{ width: `${Math.min(100, (day.focused / day.planned) * 100)}%` }} />
            </span>
            <ul>
              {day.tasks.map((task) => (
                <li key={task.title}>
                  <span
                    className={s.stacked}
                    data-category={task.category}
                    data-missed={task.done ? undefined : ""}
                    aria-hidden="true"
                  />
                  <span>
                    {task.title}
                    {task.done ? null : <em> (not done)</em>}
                  </span>
                  <span>{span(task.focused)}</span>
                </li>
              ))}
            </ul>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
      <p className={s.legend}>A dashed pebble was planned and not finished.</p>
    </section>
  )
}
