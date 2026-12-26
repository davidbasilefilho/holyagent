"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Popover } from "@base-ui/react/popover"
import { Progress } from "@base-ui/react/progress"
import {
  IconArrowBackUp,
  IconArrowsHorizontal,
  IconBook2,
  IconBriefcase,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconFriends,
  IconHeartbeat,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconShoppingBag,
  IconStack2,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import { type ReactNode, useLayoutEffect, useRef, useState } from "react"

import { useNow } from "../../_tide/clock"
import {
  CATEGORY_NAMES,
  type Category,
  type Task,
  WEEK,
  WEEK_CATEGORIES,
  WEEK_TOTAL,
} from "../../_tide/data"
import { prefersReducedMotion } from "../../_tide/motion"
import { Notices } from "../../_tide/notices"
import { PlaceBar } from "../../_tide/place-bar"
import { openingMinute } from "../../_tide/schedule"
import { TaskDialog } from "../../_tide/task-dialog"
import {
  clock,
  countdown,
  DAY_LENGTH,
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

import css from "./river.module.css"

const MOTION = { duration: 620, easing: "cubic-bezier(0.25, 0.6, 0.2, 1)" }

const ICONS = {
  work: IconBriefcase,
  errands: IconShoppingBag,
  health: IconHeartbeat,
  learning: IconBook2,
  people: IconFriends,
} as const satisfies Record<Category, typeof IconBook2>

const THEME = `${css.theme} ${fonts}`

function Mark({ category }: { readonly category: Category }) {
  const Icon = ICONS[category]
  return (
    <span aria-hidden className={css.mark} data-category={category}>
      <Icon size={16} stroke={1.75} />
    </span>
  )
}

const mark = (category: Category) => <Mark category={category} />

const itemOf = (id: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-item="${id}"]`)].find((element) =>
    element.checkVisibility(),
  )

/** Vision 2: tasks afloat on the water of the day, and a focus band that fills with it. */
export function River() {
  const tray = useRef<HTMLElement | null>(null)
  const band = useRef<HTMLDivElement | null>(null)
  const water = useRef<HTMLDivElement | null>(null)
  const [menu, setMenu] = useState<string | null>(null)
  const closed = useRef({ id: "", at: 0 })

  const tide = useTide({
    policy: "nearest",
    motion: MOTION,
    tray,
    scroller: band,
    axis: "x",
    locate: (x, y) => {
      const frame = band.current?.getBoundingClientRect()
      const box = water.current?.getBoundingClientRect()
      if (!frame || !box || x < frame.left || x > frame.right) return null
      if (y < frame.top || y > frame.bottom) return null
      return DAY_START + ((x - box.left) / box.width) * DAY_LENGTH
    },
  })
  const { now, minute, totals, tasks } = tide

  const openMenu = (task: Task) => {
    // Pressing the open task closes its actions; this click is the end of that press.
    if (closed.current.id === task.id && performance.now() - closed.current.at < 350) return
    tide.select(task.id)
    setMenu(task.id)
  }
  const closeMenu = () => {
    if (menu !== null) closed.current = { id: menu, at: performance.now() }
    setMenu(null)
  }

  const behavior = () => (prefersReducedMotion() ? "auto" : "smooth") as ScrollBehavior
  const drift = (direction: number) =>
    band.current?.scrollBy({
      left: direction * band.current.clientWidth * 0.6,
      behavior: behavior(),
    })
  const toNow = () => {
    const box = band.current
    const all = water.current
    if (!box || !all) return
    const x = (((minute ?? DAY_START) - DAY_START) / DAY_LENGTH) * all.offsetWidth
    box.scrollTo({ left: x - box.clientWidth * 0.4, behavior: behavior() })
  }

  const known = minute !== null
  const openAt = openingMinute(tasks, minute ?? DAY_START)
  const opening = useRef(openAt)
  useLayoutEffect(() => {
    opening.current = openAt
  })
  useLayoutEffect(() => {
    const box = band.current
    const all = water.current
    if (!known || !box || !all) return
    box.scrollLeft =
      ((opening.current - DAY_START) / DAY_LENGTH) * all.offsetWidth - box.clientWidth * 0.4
  }, [known])

  return (
    <main className={`${css.page} ${THEME}`}>
      <header className={css.header}>
        <h1>{now === 0 ? "\u00a0" : `${weekdayName(now)}, ${dayNumber(now)} ${monthName(now)}`}</h1>
        <div className={css.headerActions}>
          <button type="button" className={css.button} onClick={() => tide.openAdd()}>
            <IconPlus aria-hidden size={20} stroke={1.75} /> Add task
          </button>
          <Review />
        </div>
        <Progress.Root
          className={css.day}
          aria-label="Focused of the day’s plan"
          value={Math.round(totals.share * 100)}
        >
          <Progress.Track className={css.dayTrack}>
            <span style={vars({ "--share": totals.share })} />
          </Progress.Track>
        </Progress.Root>
        <p className={css.dayWords}>
          <span>
            {duration(Math.floor(totals.focused))} of {duration(totals.planned)} focused
          </span>
          <span>
            {totals.done} of {totals.count} done
          </span>
        </p>
        <div className={css.controls}>
          <button type="button" className={css.round} onClick={() => drift(-1)}>
            <IconChevronLeft aria-hidden size={20} stroke={1.75} /> Earlier
          </button>
          <button type="button" className={css.round} onClick={toNow}>
            Now
          </button>
          <button type="button" className={css.round} onClick={() => drift(1)}>
            Later <IconChevronRight aria-hidden size={20} stroke={1.75} />
          </button>
        </div>
      </header>

      <section className={css.river} aria-label="Today on the water">
        <div className={css.shore}>
          <div ref={band} className={css.band}>
            <div ref={water} className={css.hours}>
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  className={css.hour}
                  style={vars({ "--at": hour * 60 - DAY_START })}
                >
                  {clock(hour * 60)}
                </span>
              ))}
              <div aria-hidden className={css.water}>
                {tide.scheduled.map((task) => (
                  <span
                    key={task.id}
                    className={css.deep}
                    style={vars({
                      "--at": task.start - DAY_START,
                      "--long": task.minutes,
                      "--share": tide.shareOf(task),
                    })}
                  >
                    <span />
                  </span>
                ))}
              </div>
              <ol>
                {tide.scheduled.map((task) => (
                  <li
                    key={task.id}
                    data-move={task.id}
                    data-lifted={tide.placing?.task.id === task.id}
                    data-live={tide.timer?.id === task.id && tide.running}
                    className={css.float}
                    style={vars({ "--at": task.start - DAY_START, "--long": task.minutes })}
                  >
                    <button
                      type="button"
                      data-item={task.id}
                      data-category={task.category}
                      data-narrow={task.minutes < 30}
                      data-done={task.done}
                      className={css.block}
                      aria-haspopup="dialog"
                      aria-expanded={menu === task.id}
                      onPointerDown={(event) => tide.grab(event, task)}
                      onClick={() => openMenu(task)}
                    >
                      {task.done ? (
                        <span aria-hidden className={css.mark} data-done>
                          <IconCheck size={16} stroke={2.25} />
                        </span>
                      ) : (
                        <Mark category={task.category} />
                      )}
                      <strong>{task.title}</strong>
                      <span aria-hidden className={css.when}>
                        {clock(task.start)} to {clock(task.start + task.minutes)}
                      </span>
                      <span className={css.hidden}>
                        , {CATEGORY_NAMES[task.category]},{" "}
                        {describeTask(task, tide.secondsOf(task))}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              <div aria-hidden className={css.front} />
              {tide.shownMinute === null ? null : (
                <div
                  aria-hidden
                  className={css.now}
                  style={vars({ "--at": tide.shownMinute - DAY_START })}
                >
                  <span>{clock(tide.shownMinute)}</span>
                </div>
              )}
              {tide.placing === null || tide.placing.start === null ? null : (
                <div
                  data-preview
                  className={css.preview}
                  style={vars({
                    "--at": tide.placing.start - DAY_START,
                    "--long": tide.placing.task.minutes,
                  })}
                >
                  {clock(tide.placing.start)}
                </div>
              )}
            </div>
          </div>
          <PlaceBar
            tide={tide}
            className={css.placeBar}
            earlier={
              <>
                <IconChevronLeft aria-hidden size={18} /> Earlier
              </>
            }
            later={
              <>
                Later <IconChevronRight aria-hidden size={18} />
              </>
            }
          >
            {tide.placing?.task.title}
            {tide.placing?.start == null ? null : (
              <span>, {span(tide.placing.start, tide.placing.task.minutes)}</span>
            )}
          </PlaceBar>
        </div>
      </section>

      <div className={css.bank}>
        <section
          ref={tray}
          className={css.shelf}
          aria-labelledby="shelf-title"
          data-target={tide.placing?.returning === true}
        >
          <h2 id="shelf-title">On the shelf</h2>
          {tide.waiting.length === 0 ? (
            <p>The shelf is empty. Everything is out on the water.</p>
          ) : (
            <ul>
              {tide.waiting.map((task) => (
                <li
                  key={task.id}
                  data-move={task.id}
                  data-lifted={tide.placing?.via === "pointer" && tide.placing.task.id === task.id}
                >
                  <button
                    type="button"
                    data-item={task.id}
                    data-category={task.category}
                    className={css.chip}
                    aria-haspopup="dialog"
                    aria-expanded={menu === task.id}
                    onPointerDown={(event) => tide.grab(event, task)}
                    onClick={() => openMenu(task)}
                  >
                    <Mark category={task.category} />
                    <strong data-done={task.done}>{task.title}</strong>
                    <span>{duration(task.minutes)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <Focus tide={tide} />
      </div>

      <Actions tide={tide} id={menu} close={closeMenu} />
      {tide.placing?.via === "pointer" ? (
        <div ref={tide.holdGhost} className={css.ghost} data-category={tide.placing.task.category}>
          <Mark category={tide.placing.task.category} />
          <strong>{tide.placing.task.title}</strong>
          <span>
            {tide.placing.returning ? "Back to the shelf" : duration(tide.placing.task.minutes)}
          </span>
        </div>
      ) : null}
      <TaskDialog tide={tide} theme={THEME} mark={mark} />
      <Notices theme={THEME} viewport={css.toasts} toast={undefined} />
    </main>
  )
}

/** The actions of one task, in a small panel that opens from its block or chip. */
function Actions({
  tide,
  id,
  close,
}: {
  readonly tide: Tide
  readonly id: string | null
  readonly close: () => void
}) {
  // The last task stays in the panel while it fades out.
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
          sideOffset={10}
          collisionPadding={16}
        >
          <Popover.Popup
            className={css.actions}
            finalFocus={() =>
              home.current === "item" && last !== null ? (itemOf(last) ?? false) : false
            }
          >
            {task === undefined ? null : (
              <>
                <Popover.Title className={css.actionsTitle}>
                  {task.title}
                  <span>
                    {task.start === null
                      ? `${duration(task.minutes)}, on the shelf`
                      : span(task.start, task.minutes)}
                  </span>
                </Popover.Title>
                <div>
                  <button
                    type="button"
                    onClick={act("item", (one) => tide.setDone(one, !one.done))}
                  >
                    {task.done ? <IconArrowBackUp aria-hidden /> : <IconCheck aria-hidden />}
                    {task.done ? "Reopen" : "Done"}
                  </button>
                  <button
                    type="button"
                    onClick={act("item", (one) => (live ? tide.pause() : tide.start(one)))}
                  >
                    {live ? <IconPlayerPause aria-hidden /> : <IconPlayerPlay aria-hidden />}
                    {live ? "Pause focus" : "Start focus"}
                  </button>
                  <button type="button" onClick={act("elsewhere", tide.placeByKeys)}>
                    <IconArrowsHorizontal aria-hidden />
                    {task.start === null ? "Set afloat" : "Move"}
                  </button>
                  {task.start === null ? null : (
                    <button type="button" onClick={act("elsewhere", tide.unschedule)}>
                      <IconStack2 aria-hidden /> To the shelf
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

function Focus({ tide }: { readonly tide: Tide }) {
  const { focus, left, running, timer } = tide
  if (focus === null)
    return (
      <section className={css.focus} aria-labelledby="focus-title">
        <h2 id="focus-title">Nothing in focus</h2>
        <p className={css.plan}>Choose a task on the water or on the shelf, and it waits here.</p>
        <div aria-hidden className={css.trough} />
      </section>
    )
  return (
    <section className={css.focus} aria-labelledby="focus-title">
      <div className={css.focusHead}>
        <h2 id="focus-title">{focus.title}</h2>
        <p className={css.plan}>
          <Mark category={focus.category} />
          {CATEGORY_NAMES[focus.category]},{" "}
          {focus.start === null
            ? `${duration(focus.minutes)}, on the shelf`
            : span(focus.start, focus.minutes)}
        </p>
      </div>
      <div className={css.trough} data-running={running}>
        <div aria-hidden className={css.fill} style={vars({ "--share": tide.shareOf(focus) })} />
        <p className={css.timer}>
          {left < 0 ? "+" : ""}
          {countdown(Math.abs(left))}
        </p>
        <p className={css.left}>
          {left < 0 ? "over the plan" : `left of ${duration(focus.minutes)}`}
          <span>{duration(Math.floor(tide.spent / 60))} focused</span>
        </p>
      </div>
      <div className={css.timerButtons}>
        <button
          type="button"
          data-start
          className={css.primary}
          onClick={() => (running ? tide.pause() : tide.start(focus))}
        >
          {running ? (
            <IconPlayerPause aria-hidden size={20} />
          ) : (
            <IconPlayerPlay aria-hidden size={20} />
          )}
          {running ? "Pause" : timer === null ? "Start focus" : "Resume"}
        </button>
        <button type="button" className={css.button} disabled={timer === null} onClick={tide.stop}>
          <IconPlayerStop aria-hidden size={20} /> Stop
        </button>
        <button
          type="button"
          className={css.button}
          title="Add five minutes you spent without the timer"
          onClick={() => tide.log(focus, 5)}
        >
          <IconPlus aria-hidden size={20} /> 5 min
        </button>
      </div>
    </section>
  )
}

// The swell of the week: a smooth curve through each day's hours, drawn once.
const CHART = { width: 480, height: 200, top: 36, bottom: 8 }
const TALLEST = Math.max(...WEEK.flatMap((day) => [day.planned, day.focused]))

const pointsOf = (values: ReadonlyArray<number>) =>
  values.map((value, index) => ({
    x: ((index + 0.5) * CHART.width) / values.length,
    y: CHART.height - CHART.bottom - (value / TALLEST) * (CHART.height - CHART.top - CHART.bottom),
  }))

const curve = (points: ReadonlyArray<{ readonly x: number; readonly y: number }>) => {
  const first = points[0]
  const last = points.at(-1)
  if (!first || !last) return ""
  const all = [{ x: 0, y: first.y }, ...points, { x: CHART.width, y: last.y }]
  return all
    .map((point, index) => {
      const before = all[index - 1]
      if (!before) return `M${point.x} ${point.y.toFixed(1)}`
      const middle = ((before.x + point.x) / 2).toFixed(1)
      return `C${middle} ${before.y.toFixed(1)} ${middle} ${point.y.toFixed(1)} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`
    })
    .join("")
}

const FOCUSED = pointsOf(WEEK.map((day) => day.focused))
const SWELL = curve(FOCUSED)
const PLAN = curve(pointsOf(WEEK.map((day) => day.planned)))
const BEST = WEEK.reduce((best, day) => (day.focused > best.focused ? day : best))

/** The weekly review: a sheet from the side, with the week's focus as one swell. */
function Review() {
  return (
    <Dialog.Root>
      <Dialog.Trigger className={css.button}>
        <IconRipple aria-hidden size={20} stroke={1.75} /> Weekly review
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${css.scrim} ${THEME}`} />
        <Dialog.Popup className={`${css.sheet} ${THEME}`}>
          <ReviewBody
            close={
              <Dialog.Close className={css.close} aria-label="Close">
                <IconX aria-hidden size={22} stroke={1.75} />
              </Dialog.Close>
            }
          />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function ReviewBody({ close }: { readonly close: ReactNode }) {
  const now = useNow()
  return (
    <>
      <div className={css.sheetHead}>
        <Dialog.Title className={css.sheetTitle}>Last week</Dialog.Title>
        {close}
      </div>
      <Dialog.Description className={css.sheetIntro}>
        {lastWeekLabel(now)}. {duration(WEEK_TOTAL.focused)} focused of{" "}
        {duration(WEEK_TOTAL.planned)} planned, and {WEEK_TOTAL.done} of {WEEK_TOTAL.tasks} tasks
        done. {BEST.name} was the high tide.
      </Dialog.Description>

      <figure className={css.swell}>
        <svg
          viewBox={`0 0 ${CHART.width} ${CHART.height}`}
          role="img"
          aria-label={`Focused time each day: ${WEEK.map((day) => `${day.name} ${duration(day.focused)}`).join(", ")}`}
        >
          <path
            className={css.swellArea}
            d={`${SWELL}L${CHART.width} ${CHART.height}L0 ${CHART.height}Z`}
          />
          <path className={css.swellLine} d={SWELL} />
          <path className={css.planLine} d={PLAN} />
          {FOCUSED.map((point, index) => (
            <circle key={WEEK[index]?.name} cx={point.x} cy={point.y} r={4} />
          ))}
        </svg>
        <div aria-hidden className={css.swellDays}>
          {WEEK.map((day) => (
            <span key={day.name}>{day.short}</span>
          ))}
        </div>
        <figcaption>
          <span data-key="focused">Focused</span>
          <span data-key="planned">Planned</span>
        </figcaption>
      </figure>

      <table className={css.days}>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Focused</th>
            <th scope="col">Planned</th>
            <th scope="col">Done</th>
          </tr>
        </thead>
        <tbody>
          {WEEK.map((day) => (
            <tr key={day.name}>
              <th scope="row">{day.name}</th>
              <td>{duration(day.focused)}</td>
              <td>{duration(day.planned)}</td>
              <td>
                {day.done} of {day.tasks.length}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className={css.whereTitle}>Where the focus went</h3>
      <ul className={css.where}>
        {WEEK_CATEGORIES.map(({ category, focused }) => (
          <li key={category} data-category={category}>
            <Mark category={category} />
            {CATEGORY_NAMES[category]} <span>{duration(focused)}</span>
          </li>
        ))}
      </ul>
    </>
  )
}
