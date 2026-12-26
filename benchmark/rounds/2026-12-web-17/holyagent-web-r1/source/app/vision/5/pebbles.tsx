"use client"

import { Popover } from "@base-ui/react/popover"
import {
  IconArrowBackUp,
  IconArrowDown,
  IconArrowsVertical,
  IconArrowUp,
  IconBottle,
  IconBriefcase,
  IconCalendarWeek,
  IconCheck,
  IconHeart,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconSailboat,
  IconSchool,
  IconShoppingCart,
  IconStack2,
  IconTrash,
  IconUsers,
} from "@tabler/icons-react"
import { type RefObject, useLayoutEffect, useRef, useState } from "react"

import {
  CATEGORY_NAMES,
  type Category,
  type Task,
  WEEK,
  WEEK_CATEGORIES,
  WEEK_TOTAL,
} from "../../_tide/data"
import { prefersReducedMotion, swapView, visible } from "../../_tide/motion"
import { Notices } from "../../_tide/notices"
import { PlaceBar } from "../../_tide/place-bar"
import { openingMinute } from "../../_tide/schedule"
import { TaskDialog } from "../../_tide/task-dialog"
import {
  clock,
  countdown,
  DAY_START,
  dayNumber,
  duration,
  HOURS,
  lastWeekLabel,
  monthName,
  span,
  weekdayName,
} from "../../_tide/time"
import { describeTask, type Tide, useTide, vars } from "../../_tide/use-tide"
import { fonts } from "./fonts"
import {
  bendAt,
  COURSE,
  hourSide,
  JAR,
  outlineOf,
  PER_MINUTE,
  pileOf,
  sidesOf,
  sizeOf,
  STREAM,
  STREAM_HEIGHT,
} from "./shapes"

import css from "./pebbles.module.css"

/** A drop with a small overshoot, then rest. */
const SPRING =
  "linear(0, 0.035 2.1%, 0.281 6.7%, 0.723 12.9%, 0.938 16.7%, 1.077 20.4%, 1.113 24.3%, 1.108 28%, 1.036 38%, 0.991 45%, 0.982 53.8%, 0.998 69.8%, 1)"
const MOTION = { duration: 760, easing: SPRING }

const ICONS = {
  work: IconBriefcase,
  errands: IconShoppingCart,
  health: IconHeart,
  learning: IconSchool,
  people: IconUsers,
} as const satisfies Record<Category, typeof IconHeart>

const THEME = `${css.theme} ${fonts}`

const VIEWS = [
  { name: "tray", label: "Pile", Icon: IconStack2 },
  { name: "stream", label: "Stream", Icon: IconRipple },
  { name: "jar", label: "Jar", Icon: IconBottle },
  { name: "week", label: "Last week", Icon: IconCalendarWeek },
] as const

type View = (typeof VIEWS)[number]["name"]

/** A pebble: its size says how long the task takes, and the wet part how much has been done. */
function Stone({
  task,
  share = 0,
}: {
  readonly task: Pick<Task, "id" | "category" | "minutes" | "done">
  readonly share?: number
}) {
  const Icon = task.done ? IconCheck : ICONS[task.category]
  const size = sizeOf(task.minutes)
  return (
    <span
      aria-hidden
      className={css.stone}
      data-category={task.category}
      style={{
        ...vars({ "--size": `${size}px`, "--share": `${Math.round(share * 100)}%` }),
        borderRadius: outlineOf(task.id),
      }}
    >
      <Icon size={size < 50 ? 20 : 24} stroke={task.done ? 3 : 2} />
    </span>
  )
}

const mark = (category: Category) => {
  const Icon = ICONS[category]
  return (
    <span aria-hidden className={css.dot} data-category={category}>
      <Icon size={16} stroke={2.25} />
    </span>
  )
}

const itemOf = (id: string) => visible(`[data-item="${id}"]`)

/** Vision 5: a tray of pebbles, a stream for the day, a jar for focus and last week in stacks. */
export function Pebbles() {
  const [view, setView] = useState<View>("stream")
  const [menu, setMenu] = useState<string | null>(null)
  const closed = useRef({ id: "", at: 0 })
  const tray = useRef<HTMLElement | null>(null)
  const scroller = useRef<HTMLDivElement | null>(null)
  const stream = useRef<HTMLDivElement | null>(null)

  const tide = useTide({
    policy: "nearest",
    motion: MOTION,
    tray,
    scroller,
    locate: (x, y) => {
      const frame = scroller.current?.getBoundingClientRect()
      const box = stream.current?.getBoundingClientRect()
      if (!frame || !box || x < frame.left || x > frame.right) return null
      if (y < frame.top || y > frame.bottom) return null
      return DAY_START + (y - box.top) / PER_MINUTE
    },
    onPlaceByKeys: () => setView("stream"),
  })
  const { now, minute, totals, tasks } = tide

  const show = (next: View) => {
    if (next === view) return
    const order = (name: View) => VIEWS.findIndex((one) => one.name === name)
    document.documentElement.dataset["slide"] = order(next) > order(view) ? "on" : "back"
    swapView(() => setView(next))
  }

  const openMenu = (task: Task) => {
    // Pressing the open pebble closes its actions; this click is the end of that press.
    if (closed.current.id === task.id && performance.now() - closed.current.at < 350) return
    tide.select(task.id)
    setMenu(task.id)
  }
  const closeMenu = () => {
    if (menu !== null) closed.current = { id: menu, at: performance.now() }
    setMenu(null)
  }

  const known = minute !== null
  const openAt = openingMinute(tasks, minute ?? DAY_START)
  const opening = useRef(openAt)
  useLayoutEffect(() => {
    opening.current = openAt
  })
  useLayoutEffect(() => {
    const box = scroller.current
    if (!known || !box) return
    box.scrollTop = (opening.current - DAY_START) * PER_MINUTE - box.clientHeight * 0.4
  }, [known, view])

  const toNow = () =>
    scroller.current?.scrollTo({
      top: ((minute ?? DAY_START) - DAY_START) * PER_MINUTE - scroller.current.clientHeight * 0.4,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    })

  return (
    <main className={`${css.page} ${THEME}`} data-view={view}>
      <header className={css.header}>
        <h1>
          {now === 0 ? "\u00a0" : `${weekdayName(now)} ${dayNumber(now)}`}{" "}
          <span>{now === 0 ? "" : monthName(now)}</span>
        </h1>
        <p>
          <span>
            <strong>{duration(Math.floor(totals.focused))}</strong> focused of{" "}
            {duration(totals.planned)}
          </span>
          <span>
            <strong>
              {totals.done} of {totals.count}
            </strong>{" "}
            done
          </span>
        </p>
        <button type="button" className={css.button} onClick={() => tide.openAdd()}>
          <IconPlus aria-hidden size={20} stroke={2.5} /> Add task
        </button>
      </header>

      <div className={css.shore}>
        <Tray tide={tide} tray={tray} menu={menu} onOpen={openMenu} />
        <section className={css.stream} aria-labelledby="stream-title">
          <div className={css.head}>
            <h2 id="stream-title">Today’s stream</h2>
            <button type="button" className={css.small} onClick={toNow}>
              <IconSailboat aria-hidden size={18} stroke={2.25} /> Now
            </button>
          </div>
          <div ref={scroller} className={css.scroller}>
            <Stream tide={tide} stream={stream} menu={menu} onOpen={openMenu} />
          </div>
          <PlaceBar
            tide={tide}
            className={css.placeBar}
            earlier={
              <>
                <IconArrowUp aria-hidden size={18} stroke={2.5} /> Earlier
              </>
            }
            later={
              <>
                <IconArrowDown aria-hidden size={18} stroke={2.5} /> Later
              </>
            }
          >
            <strong>{tide.placing?.task.title}</strong>
            {tide.placing?.start == null
              ? null
              : ` ${span(tide.placing.start, tide.placing.task.minutes)}`}
          </PlaceBar>
        </section>
        <Jar tide={tide} />
        <Week now={now} />
      </div>

      <nav aria-label="Sections" className={css.tabs}>
        {VIEWS.map(({ name, label, Icon }) => (
          <button
            key={name}
            type="button"
            data-name={name}
            aria-pressed={view === name}
            onClick={() => show(name)}
          >
            <Icon aria-hidden size={24} stroke={2} />
            {name === "jar" && tide.running ? (
              <span>
                <span className={css.hidden}>Jar, </span>
                {countdown(tide.left)}
              </span>
            ) : (
              label
            )}
          </button>
        ))}
      </nav>

      <Actions tide={tide} id={menu} close={closeMenu} onStart={() => show("jar")} />
      {tide.placing?.via === "pointer" ? (
        <div ref={tide.holdGhost} className={css.ghost}>
          <Stone task={tide.placing.task} />
          <span className={css.card}>
            <strong>{tide.placing.task.title}</strong>
            <span>
              {tide.placing.returning
                ? "Back to the pile"
                : tide.placing.start === null
                  ? duration(tide.placing.task.minutes)
                  : clock(tide.placing.start)}
            </span>
          </span>
        </div>
      ) : null}
      <TaskDialog
        tide={tide}
        theme={THEME}
        mark={mark}
        size={(category, minutes) => (
          <div aria-hidden className={css.sample}>
            <Stone task={{ id: "sample", category, minutes, done: false }} />
          </div>
        )}
      />
      <Notices theme={THEME} viewport={css.toasts} toast={undefined} />
    </main>
  )
}

function Tray({
  tide,
  tray,
  menu,
  onOpen,
}: {
  readonly tide: Tide
  readonly tray: RefObject<HTMLElement | null>
  readonly menu: string | null
  readonly onOpen: (task: Task) => void
}) {
  const { waiting, placing } = tide
  return (
    <section
      ref={tray}
      className={css.tray}
      aria-labelledby="tray-title"
      data-target={placing?.returning === true}
    >
      <div className={css.head}>
        <h2 id="tray-title">Pebble pile</h2>
      </div>
      {waiting.length === 0 ? (
        <p>The pile is empty. Every pebble is in the stream.</p>
      ) : (
        <ul>
          {waiting.map((task) => (
            <li
              key={task.id}
              data-move={task.id}
              data-lifted={placing?.via === "pointer" && placing.task.id === task.id}
            >
              <button
                type="button"
                data-item={task.id}
                className={css.pebble}
                aria-haspopup="dialog"
                aria-expanded={menu === task.id}
                onPointerDown={(event) => tide.grab(event, task)}
                onClick={() => onOpen(task)}
              >
                <Stone task={task} share={tide.shareOf(task)} />
                <span className={css.card}>
                  <strong data-done={task.done}>{task.title}</strong>
                  <span>
                    <span className={css.hidden}>{CATEGORY_NAMES[task.category]}, </span>
                    {duration(task.minutes)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const yOf = (minute: number) => `${((minute - DAY_START) * PER_MINUTE).toFixed(1)}px`

function Stream({
  tide,
  stream,
  menu,
  onOpen,
}: {
  readonly tide: Tide
  readonly stream: RefObject<HTMLDivElement | null>
  readonly menu: string | null
  readonly onOpen: (task: Task) => void
}) {
  const { placing, shownMinute } = tide
  const seats = sidesOf(tide.scheduled)
  const landing = placing === null ? null : placing.start
  const middle = landing === null || placing === null ? 0 : landing + placing.task.minutes / 2
  return (
    <div ref={stream} className={css.course} style={{ height: STREAM_HEIGHT }}>
      <svg
        aria-hidden
        className={css.water}
        data-running={tide.running}
        viewBox={`${-STREAM.half} 0 ${STREAM.half * 2} ${STREAM_HEIGHT}`}
        preserveAspectRatio="none"
      >
        <path d={COURSE} strokeWidth={STREAM.water + 12} />
        <path d={COURSE} strokeWidth={STREAM.water} />
        <path d={COURSE} strokeWidth={3} transform="translate(-30 0)" />
        <path d={COURSE} strokeWidth={3} transform="translate(26 0)" />
      </svg>
      {HOURS.map((hour) => (
        <span
          key={hour}
          aria-hidden
          className={css.hour}
          data-side={hourSide(hour * 60, seats)}
          style={vars({ "--y": yOf(hour * 60), "--x": bendAt(hour * 60).toFixed(3) })}
        >
          {clock(hour * 60)}
        </span>
      ))}
      <ol>
        {seats.map(({ task, middle: center, side }) => (
          <li
            key={task.id}
            data-move={task.id}
            data-side={side}
            data-lifted={placing?.task.id === task.id}
            className={css.seat}
            style={vars({
              "--y": yOf(center),
              "--x": bendAt(center).toFixed(3),
              "--size": `${sizeOf(task.minutes)}px`,
            })}
          >
            <button
              type="button"
              data-item={task.id}
              className={css.pebble}
              data-live={tide.timer?.id === task.id && tide.running}
              aria-haspopup="dialog"
              aria-expanded={menu === task.id}
              onPointerDown={(event) => tide.grab(event, task)}
              onClick={() => onOpen(task)}
            >
              <Stone task={task} share={task.done ? 1 : tide.shareOf(task)} />
              <span className={css.card}>
                <strong data-done={task.done}>{task.title}</strong>
                <span aria-hidden>
                  {clock(task.start)} to {clock(task.start + task.minutes)}
                </span>
                <span className={css.hidden}>
                  , {CATEGORY_NAMES[task.category]}, {describeTask(task, tide.secondsOf(task))}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      {shownMinute === null ? null : (
        <span
          aria-hidden
          className={css.boat}
          data-side={hourSide(shownMinute, seats)}
          style={vars({ "--y": yOf(shownMinute), "--x": bendAt(shownMinute).toFixed(3) })}
        >
          <IconSailboat size={22} stroke={2} />
          <span>{clock(shownMinute)}</span>
        </span>
      )}
      {placing === null || landing === null ? null : (
        <span
          data-preview
          className={css.landing}
          style={{
            ...vars({
              "--y": yOf(middle),
              "--x": bendAt(middle).toFixed(3),
              "--size": `${sizeOf(placing.task.minutes)}px`,
            }),
            borderRadius: outlineOf(placing.task.id),
          }}
        >
          {clock(landing)}
        </span>
      )}
    </div>
  )
}

function Actions({
  tide,
  id,
  close,
  onStart,
}: {
  readonly tide: Tide
  readonly id: string | null
  readonly close: () => void
  readonly onStart: () => void
}) {
  // The last task stays in the bubble while it fades out.
  const [last, setLast] = useState<string | null>(null)
  if (id !== null && id !== last) setLast(id)
  const home = useRef<"item" | "elsewhere">("item")
  const task = tide.tasks.find((one) => one.id === (id ?? last))
  const act = (focus: "item" | "elsewhere", run: (task: Task) => void) => () => {
    if (task === undefined) return
    home.current = focus
    close()
    run(task)
  }
  const live = task !== undefined && tide.timer?.id === task.id && tide.running
  return (
    <Popover.Root
      open={id !== null && task !== undefined}
      onOpenChange={(open) => {
        home.current = "item"
        if (!open) close()
      }}
    >
      <Popover.Portal>
        <Popover.Positioner
          className={`${css.positioner} ${THEME}`}
          anchor={() => (last === null ? null : (itemOf(last) ?? null))}
          sideOffset={8}
          collisionPadding={12}
        >
          <Popover.Popup
            className={css.bubble}
            finalFocus={() =>
              home.current === "item" && last !== null ? (itemOf(last) ?? false) : false
            }
          >
            {task === undefined ? null : (
              <>
                <Popover.Title>
                  {task.title}
                  <span>
                    {task.start === null
                      ? `${duration(task.minutes)}, in the pile`
                      : span(task.start, task.minutes)}
                  </span>
                </Popover.Title>
                <div>
                  <button
                    type="button"
                    onClick={act("item", (one) => {
                      if (live) tide.pause()
                      else {
                        tide.start(one)
                        if (window.matchMedia("(max-width: 719px)").matches) onStart()
                      }
                    })}
                  >
                    {live ? <IconPlayerPause aria-hidden /> : <IconPlayerPlay aria-hidden />}
                    {live ? "Pause" : "Start focus"}
                  </button>
                  <button
                    type="button"
                    onClick={act("item", (one) => tide.setDone(one, !one.done))}
                  >
                    {task.done ? <IconArrowBackUp aria-hidden /> : <IconCheck aria-hidden />}
                    {task.done ? "Reopen" : "Done"}
                  </button>
                  <button type="button" onClick={act("elsewhere", tide.placeByKeys)}>
                    <IconArrowsVertical aria-hidden />
                    {task.start === null ? "Put in stream" : "Move"}
                  </button>
                  {task.start === null ? null : (
                    <button type="button" onClick={act("elsewhere", tide.unschedule)}>
                      <IconStack2 aria-hidden /> Back to pile
                    </button>
                  )}
                  <button type="button" onClick={act("elsewhere", tide.openEdit)}>
                    <IconPencil aria-hidden /> Edit
                  </button>
                  <button type="button" onClick={act("elsewhere", tide.remove)}>
                    <IconTrash aria-hidden /> Remove
                  </button>
                </div>
              </>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

const WAVE =
  "M-220 0C-190 -7 -140 -7 -110 0S-30 7 0 0S80 -7 110 0S190 7 220 0S300 -7 330 0V260H-220Z"
const GLASS =
  "M62 34V46C62 56 20 58 20 90V212C20 230 32 240 50 240H170C188 240 200 230 200 212V90C200 58 158 56 158 46V34"

function Jar({ tide }: { readonly tide: Tide }) {
  const { focus, left, running, timer, spent } = tide
  const share = focus === null ? 0 : tide.shareOf(focus)
  const pile = pileOf(focus?.minutes ?? 30)
  const dropped = focus === null ? 0 : Math.floor(spent / 60 / pile.unit + 0.001)
  const time = countdown(Math.abs(left))
  return (
    <section className={css.jar} aria-labelledby="jar-title" data-category={focus?.category}>
      <div className={css.head}>
        <h2 id="jar-title">{focus === null ? "Empty jar" : focus.title}</h2>
      </div>
      <svg
        viewBox="0 0 220 250"
        role="img"
        aria-label={focus === null ? "An empty jar" : `The jar is ${Math.round(share * 100)}% full`}
        data-running={running}
      >
        <defs>
          <clipPath id="inside">
            <path d={`${GLASS}Z`} />
          </clipPath>
        </defs>
        <path className={css.glass} d={`${GLASS}Z`} />
        <g clipPath="url(#inside)">
          {focus === null
            ? null
            : pile.pebbles.map((pebble, index) => (
                <g
                  key={`${focus.id}-${index}`}
                  transform={`translate(${pebble.x.toFixed(1)} ${pebble.y.toFixed(1)}) rotate(${pebble.turn})`}
                >
                  <ellipse
                    className={index < dropped ? css.inJar : css.toCome}
                    rx={pile.width / 2}
                    ry={pile.height / 2}
                    style={vars({ "--order": index })}
                  />
                </g>
              ))}
          <g
            className={css.level}
            style={{
              transform: `translateY(${(JAR.floor + 12 - share * (JAR.floor + 6 - JAR.brim)).toFixed(2)}px)`,
            }}
          >
            <path className={css.wave} d={WAVE} />
          </g>
        </g>
        <path className={css.rim} d={GLASS} />
        <rect className={css.lid} x={54} y={14} width={112} height={22} rx={9} />
        <path className={css.shine} d="M36 98V176" />
      </svg>
      {focus === null ? (
        <p className={css.left}>Choose a pebble and start focus to fill it.</p>
      ) : (
        <>
          <p className={css.timer}>
            <span className={css.hidden}>
              {left < 0 ? "+" : ""}
              {time}
            </span>
            {Array.from(`${left < 0 ? "+" : ""}${time}`).map((digit, index) => (
              <span key={index} aria-hidden data-colon={digit === ":"}>
                {digit}
              </span>
            ))}
          </p>
          <p className={css.left}>
            {left < 0 ? "over the plan" : "left"}, {duration(Math.floor(spent / 60))} of{" "}
            {duration(focus.minutes)} in the jar
          </p>
          <div className={css.controls}>
            <button
              type="button"
              data-start
              className={css.primary}
              onClick={() => (running ? tide.pause() : tide.start(focus))}
            >
              {running ? (
                <IconPlayerPause aria-hidden size={22} stroke={2.25} />
              ) : (
                <IconPlayerPlay aria-hidden size={22} stroke={2.25} />
              )}
              {running ? "Pause" : timer === null ? "Start focus" : "Resume"}
            </button>
            <button
              type="button"
              className={css.button}
              disabled={timer === null}
              onClick={tide.stop}
            >
              <IconPlayerStop aria-hidden size={20} stroke={2.25} /> Stop
            </button>
            <button
              type="button"
              className={css.button}
              title="Add five minutes you spent without the timer"
              onClick={() => tide.log(focus, 5)}
            >
              +5 min
            </button>
          </div>
        </>
      )}
    </section>
  )
}

const grainOf = (minutes: number) => Math.round(9 + 1.35 * Math.sqrt(minutes))

function Week({ now }: { readonly now: number }) {
  return (
    <section className={css.week} aria-labelledby="week-title">
      <div className={css.head}>
        <h2 id="week-title">Last week</h2>
        <span>{now === 0 ? "" : lastWeekLabel(now)}</span>
      </div>
      <div aria-hidden className={css.stacks}>
        {WEEK.map((day, index) => (
          <div key={day.name} style={vars({ "--order": index })}>
            {day.tasks
              .toSorted((a, b) => Number(b.done) - Number(a.done) || b.minutes - a.minutes)
              .map((task) => (
                <span
                  key={task.title}
                  data-done={task.done}
                  data-category={task.category}
                  style={vars({ "--grain": `${grainOf(task.minutes)}px` })}
                />
              ))}
          </div>
        ))}
      </div>
      <table>
        <thead className={css.hidden}>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Tasks done</th>
            <th scope="col">Focused</th>
            <th scope="col">Planned</th>
          </tr>
        </thead>
        <tbody>
          {WEEK.map((day) => (
            <tr key={day.name}>
              <th scope="row">{day.short}</th>
              <td>
                {day.done}/{day.tasks.length}
              </td>
              <td>{duration(day.focused)}</td>
              <td>
                <span aria-hidden>of </span>
                {duration(day.planned)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={css.sum}>
        <strong>{duration(WEEK_TOTAL.focused)}</strong> focused of {duration(WEEK_TOTAL.planned)}
      </p>
      <ul className={css.where}>
        {WEEK_CATEGORIES.map(({ category, focused }) => (
          <li key={category}>
            {mark(category)}
            {CATEGORY_NAMES[category]} <span>{duration(focused)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
