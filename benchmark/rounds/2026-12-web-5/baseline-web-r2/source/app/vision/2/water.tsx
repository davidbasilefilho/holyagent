"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Popover } from "@base-ui/react/popover"
import { Switch } from "@base-ui/react/switch"
import {
  IconArrowsHorizontal,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconGripVertical,
  IconInbox,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react"

import { cx, Group } from "../../tide/bits"
import {
  CATEGORIES,
  type CategoryId,
  DAY_END,
  DAY_START,
  datePartsOf,
  lastWeek,
  type PastDay,
  type Task,
  weekTotals,
} from "../../tide/data"
import { type Editor, TaskEditor, useEditor } from "../../tide/editor"
import { CategoryIcon } from "../../tide/icons"
import {
  agendaOf,
  dayTotals,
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

import s from "./water.module.css"

const HOUR = 180
const PAD = 40
const xOf = (minutes: number) => PAD + ((minutes - DAY_START) / 60) * HOUR
const WIDTH = xOf(DAY_END) + PAD
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => 6 + index)

const mark = (category: CategoryId) => <CategoryIcon category={category} />

/** A row of waves, `length` px long and one period longer than it needs to be, so it can drift. */
const wavesOf = (length: number, period: number, height: number, depth: number) => {
  const count = Math.ceil(length / period) + 1
  const crest = `q ${period / 4} ${-height} ${period / 2} 0 t ${period / 2} 0 `
  return `M 0 ${height} ${crest.repeat(count)} V ${depth} H 0 Z`
}

const BACK_WAVES = wavesOf(WIDTH, 260, 14, 140)
const FRONT_WAVES = wavesOf(WIDTH, 180, 10, 110)

/** The wavy right edge of the water in the focus card, as a column of waves that drifts down. */
const EDGE = `M 8 0 ${"q 14 30 0 60 t 0 60 ".repeat(8)} H 0 V 0 Z`

function Block({
  task,
  selected,
  held,
  labelWidth,
  grab,
  onSelect,
}: {
  readonly task: Scheduled
  readonly selected: boolean
  readonly held: boolean
  readonly labelWidth: number
  readonly grab: ReturnType<typeof useDrag>["grab"]
  readonly onSelect: (id: string) => void
}) {
  const width = (task.minutes / 60) * HOUR
  const small = task.minutes < 30
  return (
    <li className={s.blockPlace} style={{ left: xOf(task.start), width }}>
      <button
        type="button"
        className={cx(
          s.block,
          selected && s.blockSelected,
          task.done && s.blockDone,
          held && s.blockHeld,
        )}
        data-category={task.category}
        data-task={task.id}
        aria-pressed={selected}
        onClick={() => onSelect(task.id)}
        {...grab(task)}
      >
        <span className={s.blockTop}>
          {task.done ? (
            <IconCheck size={18} stroke={2.25} aria-label="Done:" />
          ) : (
            mark(task.category)
          )}
          {task.minutes >= 45 && <span>{lengthOf(task.minutes)}</span>}
        </span>
        <span
          className={small ? s.flag : s.blockTitle}
          style={small ? { maxWidth: labelWidth } : undefined}
        >
          {task.title}
        </span>
      </button>
    </li>
  )
}

/** The actions of the selected block. Its row is always there, so nothing below it moves. */
function ActionRow({
  task,
  tide,
  editor,
  onMove,
}: {
  readonly task: Task | undefined
  readonly tide: Tide
  readonly editor: Editor
  readonly onMove: (id: string) => void
}) {
  const { placing, placingTask } = tide
  if (placing?.by === "keys" && placingTask !== undefined && placing.start !== null)
    return (
      <div className={s.actionRow}>
        <p className={s.actionTitle}>
          {placingTask.title}
          <span>{spanOf(placing.start, placingTask.minutes)}</span>
        </p>
        <Group className={cx(s.actions, s.actionsPlacing)} label="Move the task">
          <button type="button" onClick={() => tide.nudge(-15)}>
            <IconChevronLeft size={18} aria-hidden="true" /> Earlier
          </button>
          <button type="button" onClick={() => tide.nudge(15)}>
            <IconChevronRight size={18} aria-hidden="true" /> Later
          </button>
          <button type="button" onClick={tide.letGo}>
            <IconX size={18} aria-hidden="true" /> Cancel
          </button>
          <button type="button" className={s.strong} onClick={tide.land}>
            <IconCheck size={18} aria-hidden="true" /> Put it here
          </button>
        </Group>
      </div>
    )
  if (task === undefined)
    return (
      <div className={s.actionRow}>
        <p className={s.actionHint}>Choose a task on the water to change it.</p>
      </div>
    )
  return (
    <div className={s.actionRow}>
      <p className={s.actionTitle}>
        {task.title}
        <span>{task.start === null ? "" : spanOf(task.start, task.minutes)}</span>
      </p>
      <Group className={s.actions} label={`Change ${task.title}`}>
        <button type="button" onClick={() => tide.complete(task.id, !task.done)}>
          <IconCheck size={18} aria-hidden="true" /> {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={() => tide.start(task.id)}>
          <IconPlayerPlayFilled size={16} aria-hidden="true" /> Focus
        </button>
        <button type="button" onClick={() => onMove(task.id)}>
          <IconArrowsHorizontal size={18} aria-hidden="true" /> Move
        </button>
        <button type="button" onClick={() => tide.shelve(task.id)}>
          <IconInbox size={18} aria-hidden="true" /> To shelf
        </button>
        <button type="button" onClick={() => editor.show(task)}>
          <IconPencil size={18} aria-hidden="true" /> Edit
        </button>
        <button type="button" onClick={() => tide.remove(task.id)}>
          <IconTrash size={18} aria-hidden="true" /> Remove
        </button>
      </Group>
    </div>
  )
}

function Chip({
  task,
  tide,
  editor,
  held,
  grab,
  container,
  onPlace,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly editor: Editor
  readonly held: boolean
  readonly grab: ReturnType<typeof useDrag>["grab"]
  readonly container: RefObject<HTMLElement | null>
  readonly onPlace: (id: string) => void
}) {
  return (
    <li>
      <Popover.Root>
        <Popover.Trigger
          className={cx(s.chip, held && s.chipHeld, task.done && s.chipDone)}
          data-category={task.category}
          data-task={task.id}
          {...grab(task)}
        >
          <span className={s.grip} data-grip="" aria-hidden="true">
            <IconGripVertical size={16} />
          </span>
          {task.done ? (
            <IconCheck size={18} stroke={2.25} aria-label="Done:" />
          ) : (
            mark(task.category)
          )}
          <span className={s.chipTitle}>{task.title}</span>
          <span className={s.chipLength}>{lengthOf(task.minutes)}</span>
        </Popover.Trigger>
        <Popover.Portal container={container}>
          <Popover.Positioner className={s.popupLayer} sideOffset={8} align="start">
            <Popover.Popup className={s.popup} finalFocus={afterPopup}>
              <Popover.Title className={s.popupTitle}>{task.title}</Popover.Title>
              <Popover.Description className={s.popupNote}>
                {CATEGORIES[task.category]}, {lengthOf(task.minutes)}
              </Popover.Description>
              <Popover.Close onClick={() => onPlace(task.id)}>
                <IconArrowsHorizontal size={18} aria-hidden="true" /> Put on the water
              </Popover.Close>
              <Popover.Close onClick={() => tide.start(task.id)}>
                <IconPlayerPlayFilled size={18} aria-hidden="true" /> Start focus
              </Popover.Close>
              <Popover.Close onClick={() => tide.complete(task.id, !task.done)}>
                <IconCheck size={18} aria-hidden="true" /> {task.done ? "Reopen" : "Mark done"}
              </Popover.Close>
              <Popover.Close onClick={() => editor.show(task)}>
                <IconPencil size={18} aria-hidden="true" /> Edit
              </Popover.Close>
              <Popover.Close onClick={() => tide.remove(task.id)}>
                <IconTrash size={18} aria-hidden="true" /> Remove
              </Popover.Close>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </li>
  )
}

function FocusCard({ task, tide }: { readonly task: Task | undefined; readonly tide: Tide }) {
  if (task === undefined)
    return (
      <section className={s.focus} aria-label="Focus">
        <div className={s.focusText}>
          <h2>Nothing to focus on yet</h2>
          <p>Choose a task on the water, then start the timer here.</p>
        </div>
      </section>
    )
  const active = tide.session?.id === task.id
  const running = active && tide.session?.running === true
  const left = leftOf(task)
  return (
    <section className={s.focus} aria-labelledby="focus-title" data-running={running}>
      <div
        className={s.fill}
        style={{
          transform: `translateX(${task.focused === 0 ? -106 : (shareOf(task) - 1) * 100}%)`,
        }}
        data-fast={tide.fast}
        aria-hidden="true"
      >
        <svg className={s.fillEdge} width="16" height="960">
          <path d={EDGE} />
        </svg>
      </div>
      <div className={s.focusText}>
        <h2 id="focus-title">{task.title}</h2>
        <p>
          {task.start === null
            ? `${lengthOf(task.minutes)}, not on the water yet`
            : `${spanOf(task.start, task.minutes)}, ${lengthOf(task.minutes)} planned`}
        </p>
        <div className={s.timer} role="timer" aria-label="Time left">
          {timerOf(left)}
        </div>
        <p className={s.timerNote}>
          {left === 0
            ? "The time is up."
            : running
              ? "left, and the water is rising"
              : active
                ? "left, paused"
                : task.focused > 0
                  ? `left, after ${lengthOf(Math.floor(task.focused / 60))} of focus`
                  : "to focus"}
        </p>
      </div>
      <div className={s.controls}>
        {left === 0 ? (
          <>
            <button
              type="button"
              className={s.primary}
              onClick={() => tide.complete(task.id, !task.done)}
            >
              <IconCheck size={20} aria-hidden="true" /> {task.done ? "Reopen" : "Mark done"}
            </button>
            <button type="button" className={s.quiet} onClick={() => tide.extend(task.id)}>
              <IconPlus size={18} aria-hidden="true" /> Add 15 min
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
              <button type="button" className={s.quiet} onClick={tide.stop}>
                <IconPlayerStopFilled size={16} aria-hidden="true" /> Stop
              </button>
            )}
          </>
        )}
      </div>
    </section>
  )
}

/** A smooth line through the points: each piece leaves and arrives level, like a swell. */
const swellOf = (points: ReadonlyArray<readonly [number, number]>) =>
  points
    .map(([x, y], index) => {
      const before = points[index - 1]
      if (before === undefined) return `M ${x} ${y}`
      const middle = (before[0] + x) / 2
      return `C ${middle} ${before[1]} ${middle} ${y} ${x} ${y}`
    })
    .join(" ")

function Swell({ days }: { readonly days: ReadonlyArray<PastDay> }) {
  const top = 7 * 60
  const heightOf = (minutes: number) => 200 - (minutes / top) * 200
  const lineOf = (value: (day: PastDay) => number) => {
    const points = days.map((day, index) => [index * 100 + 50, heightOf(value(day))] as const)
    const first = points[0]?.[1] ?? 200
    const last = points.at(-1)?.[1] ?? 200
    return swellOf([[0, first + 12], ...points, [700, last + 12]])
  }
  const focused = lineOf((day) => day.focused)
  return (
    <div className={s.swell} aria-hidden="true">
      <div className={s.swellPlot}>
        <svg viewBox="0 0 700 200" preserveAspectRatio="none">
          <g className={s.swellRise}>
            <path className={s.swellArea} d={`${focused} V 200 H 0 Z`} />
            <path className={s.swellLine} d={focused} />
          </g>
          <path className={s.swellPlan} d={lineOf((day) => day.planned)} />
        </svg>
        {days.map((day, index) => (
          <span
            key={day.date.weekday}
            className={s.swellValue}
            style={{
              left: `${((index + 0.5) / 7) * 100}%`,
              top: `${(heightOf(day.focused) / 200) * 100}%`,
            }}
          />
        ))}
      </div>
      <div className={s.swellDays}>
        {days.map((day) => (
          <span key={day.date.weekday}>{day.date.weekday.slice(0, 3)}</span>
        ))}
      </div>
      <p className={s.swellKey}>
        <span className={s.keyFocused} /> Focused <span className={s.keyPlan} /> Planned
      </p>
    </div>
  )
}

function WeekSheet({
  today,
  container,
}: {
  readonly today: string
  readonly container: RefObject<HTMLElement | null>
}) {
  const days = lastWeek(today)
  const totals = weekTotals(days)
  return (
    <Dialog.Root>
      <Dialog.Trigger className={s.quiet}>Last week</Dialog.Trigger>
      <Dialog.Portal container={container}>
        <Dialog.Backdrop className={s.backdrop} />
        <Dialog.Popup className={s.sheet}>
          <div className={s.sheetHead}>
            <Dialog.Title>Last week</Dialog.Title>
            <Dialog.Close className={s.round} aria-label="Close last week">
              <IconX size={20} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className={s.sheetLead}>
            You focused for {lengthOf(totals.focused)} of the {lengthOf(totals.planned)} you
            planned, and finished {totals.done} of {totals.tasks} tasks. {totals.best?.date.weekday}{" "}
            was the high water of the week.
          </Dialog.Description>
          <Swell days={days} />
          <table className={s.weekTable}>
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
                    {day.date.weekday} {day.date.day}
                  </th>
                  <td>{lengthOf(day.focused)}</td>
                  <td>{lengthOf(day.planned)}</td>
                  <td>
                    {day.done} of {day.tasks.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function Water({ builtOn }: { readonly builtOn: string }) {
  const tide = useTide({ pool: "the shelf" })
  const today = useToday(builtOn)
  const date = datePartsOf(today)
  const editor = useEditor()
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const river = useRef<HTMLDivElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const [selectedId, setSelectedId] = useState<string | null>("t4")

  const { tasks, placing, placingTask, sessionTask, notice } = tide
  const agenda = agendaOf(tasks)
  const shelf = tasks.filter(({ start }) => start === null)
  const nowMinutes = tide.now / 60
  const selected = agenda.find(({ id }) => id === selectedId)
  const totals = dayTotals(tasks)
  const focusTask =
    sessionTask ??
    selected ??
    agenda.find(({ start, minutes, done }) => !done && start + minutes > nowMinutes)
  const progress = totals.planned === 0 ? 0 : Math.min(1, totals.focused / totals.planned)

  const drag = useDrag({
    tide,
    scroller,
    axis: "x",
    scrollsPage: true,
    settle: { duration: 620, easing: "cubic-bezier(0.25, 0.8, 0.3, 1)" },
    locate: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const page = river.current?.getBoundingClientRect()
      if (box === undefined || page === undefined) return null
      if (y < box.top - 30 || y > box.bottom + 20) return null
      return DAY_START + ((x - page.left - PAD) / HOUR) * 60
    },
    onDrop: (task) => setSelectedId(task.id),
  })

  const drift = (left: number) =>
    scroller.current?.scrollTo({ left, behavior: prefersStill() ? "instant" : "smooth" })
  const driftBy = (direction: 1 | -1) => {
    const box = scroller.current
    if (box !== null) drift(box.scrollLeft + direction * Math.max(HOUR, box.clientWidth * 0.6))
  }
  const driftTo = (minutes: number) => {
    const box = scroller.current
    if (box !== null) drift(xOf(minutes) - box.clientWidth * 0.38)
  }

  // The page opens on the present moment.
  useLayoutEffect(() => {
    const box = scroller.current
    box?.scrollTo({ left: xOf(10 * 60 + 24) - box.clientWidth * 0.38, behavior: "instant" })
  }, [])

  const byKeys = placing?.by === "keys"
  const placingStart = placing?.start ?? null
  useEffect(() => {
    if (byKeys) ghost.current?.focus({ preventScroll: true })
  }, [byKeys])
  useEffect(() => {
    const box = scroller.current
    if (!byKeys || placingStart === null || box === null) return
    box.scrollTo({ left: xOf(placingStart) - box.clientWidth * 0.4, behavior: "instant" })
  }, [byKeys, placingStart])

  const place = (id: string) => {
    tide.pickUp(id, "keys")
    scroller.current?.scrollIntoView({ block: "nearest" })
  }

  const isSmall = (task: Task) => task.minutes < 30
  const labelWidthOf = (task: Scheduled) => {
    const next = agenda.find((other) => isSmall(other) && other.start > task.start)
    return Math.min(150, next === undefined ? 150 : xOf(next.start) - xOf(task.start) - 8)
  }

  return (
    <div ref={root} className={s.root}>
      <main className={s.page}>
        <header className={s.head}>
          <h1>
            {date.weekday}, {date.day} {date.month}
          </h1>
          <div className={s.headButtons}>
            <WeekSheet today={today} container={root} />
            <button type="button" className={s.primary} onClick={() => editor.show()}>
              <IconPlus size={18} aria-hidden="true" /> Add a task
            </button>
          </div>
          <div className={s.day}>
            <div className={s.dayLine} aria-hidden="true">
              <span style={{ transform: `scaleX(${progress})` }} />
            </div>
            <p>
              {lengthOf(Math.floor(totals.focused))} of {lengthOf(totals.planned)} focused,{" "}
              {totals.done} of {totals.tasks} tasks done
            </p>
          </div>
        </header>

        <section className={s.band} aria-label="The day">
          <div className={s.scroller} ref={scroller} data-dragging={drag.held !== null}>
            <div className={s.river} ref={river} style={{ width: WIDTH }}>
              {HOURS.map((hour) => (
                <span key={hour} className={s.hour} style={{ left: xOf(hour * 60) }}>
                  {timeOf(hour * 60)}
                </span>
              ))}
              <svg className={s.backWaves} width={WIDTH + 260} height="140" aria-hidden="true">
                <path d={BACK_WAVES} />
              </svg>
              <div className={s.deeps} aria-hidden="true">
                {agenda.map((task) => (
                  <span
                    key={task.id}
                    style={{
                      left: xOf(task.start),
                      width: (task.minutes / 60) * HOUR,
                      transform: `scaleX(${shareOf(task)})`,
                    }}
                  />
                ))}
              </div>
              <div
                className={s.now}
                style={{ transform: `translateX(${xOf(nowMinutes)}px)` }}
                aria-hidden="true"
              >
                <span>{timeOf(nowMinutes)}</span>
              </div>
              <ol className={s.blocks}>
                {agenda.map((task) => (
                  <Block
                    key={task.id}
                    task={task}
                    selected={task.id === selected?.id}
                    held={placing?.id === task.id}
                    labelWidth={labelWidthOf(task)}
                    grab={drag.grab}
                    onSelect={(id) => setSelectedId(id === selectedId ? null : id)}
                  />
                ))}
              </ol>
              {placing !== null && placingTask !== undefined && placing.start !== null && (
                <div
                  ref={ghost}
                  className={s.ghost}
                  style={{
                    transform: `translateX(${xOf(placing.start)}px)`,
                    width: (placingTask.minutes / 60) * HOUR,
                  }}
                  {...(byKeys
                    ? { ...placingSlider(tide, "horizontal"), "data-grip": "" }
                    : { "aria-hidden": true })}
                  {...drag.grab({ ...placingTask, start: placing.start })}
                >
                  <span>{timeOf(placing.start)}</span>
                </div>
              )}
              <svg className={s.frontWaves} width={WIDTH + 180} height="110" aria-hidden="true">
                <path d={FRONT_WAVES} />
              </svg>
            </div>
          </div>
          <div className={s.bandControls}>
            <button type="button" onClick={() => driftBy(-1)}>
              <IconChevronLeft size={18} aria-hidden="true" /> Earlier
            </button>
            <button type="button" onClick={() => driftTo(nowMinutes)}>
              Now
            </button>
            <button type="button" onClick={() => driftBy(1)}>
              Later <IconChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        </section>

        <ActionRow task={selected} tide={tide} editor={editor} onMove={place} />

        <div className={s.bank}>
          <section className={s.shelf} aria-labelledby="shelf-title" data-pool="">
            <h2 id="shelf-title">On the shelf</h2>
            <p>
              {shelf.length === 0
                ? "Everything is afloat. Drag a task here to take it off the water."
                : "Drag a task onto the water, or choose it to do more."}
            </p>
            <ul>
              {shelf.map((task) => (
                <Chip
                  key={task.id}
                  task={task}
                  tide={tide}
                  editor={editor}
                  held={drag.held?.id === task.id}
                  grab={drag.grab}
                  container={root}
                  onPlace={place}
                />
              ))}
            </ul>
          </section>
          <FocusCard task={focusTask} tide={tide} />
        </div>

        <footer className={s.foot}>
          <label htmlFor="speed">
            <Switch.Root
              id="speed"
              checked={tide.fast}
              onCheckedChange={tide.setFast}
              className={s.toggle}
            >
              <Switch.Thumb className={s.thumb} />
            </Switch.Root>
            Let the day run 60 times faster
          </label>
        </footer>
      </main>

      <div
        className={s.notice}
        data-shown={notice !== null}
        data-problem={notice?.problem ?? false}
      >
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
        <div
          ref={drag.copy}
          className={cx(s.chip, s.copy)}
          data-category={placingTask.category}
          style={{ height: Math.min(drag.held.height, 56) }}
          aria-hidden="true"
        >
          {mark(placingTask.category)}
          <span className={s.chipTitle}>{placingTask.title}</span>
          <span className={s.chipLength}>
            {placing?.start == null ? lengthOf(placingTask.minutes) : timeOf(placing.start)}
          </span>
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
        unscheduled="On the shelf"
      />
    </div>
  )
}
