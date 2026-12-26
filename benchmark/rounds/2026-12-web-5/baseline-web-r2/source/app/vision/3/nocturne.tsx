"use client"

import { Switch } from "@base-ui/react/switch"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconArrowBackUp,
  IconCheck,
  IconGripVertical,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRotateClockwise,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import { type RefObject, useEffect, useRef, useState } from "react"

import { cx, Digits, Group } from "../../tide/bits"
import {
  CATEGORIES,
  type CategoryId,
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
  leftOf,
  lengthOf,
  type Scheduled,
  shareOf,
  spanOf,
  timeOf,
  timerOf,
} from "../../tide/time"
import { useDrag } from "../../tide/use-drag"
import { placingSlider, prefersStill, type Tide, useTide, useToday } from "../../tide/use-tide"
import {
  angleOf,
  arcPath,
  BAND,
  CENTRE,
  minutesAt,
  nearestTurn,
  piecePath,
  pointAt,
  RADIUS,
  SIZE,
} from "./ring"

import s from "./nocturne.module.css"

type Grab = ReturnType<typeof useDrag>["grab"]

const HOURS = Array.from({ length: 19 }, (_, index) => 6 + index)

const mark = (category: CategoryId) => (
  <span className={s.badge} data-category={category}>
    <CategoryIcon category={category} size={16} />
  </span>
)

const turned = (degrees: number) => ({ transform: `rotate(${degrees}deg)` })

/** The dial: the hours, an arc for each task, the present and the hand of the running task. */
function Dial({
  agenda,
  tide,
  turn,
  selectedId,
  grab,
  onSelect,
}: {
  readonly agenda: ReadonlyArray<Scheduled>
  readonly tide: Tide
  readonly turn: number
  readonly selectedId: string | undefined
  readonly grab: Grab
  readonly onSelect: (id: string) => void
}) {
  const { placing, placingTask, placingConflict, sessionTask } = tide
  return (
    <svg className={s.dial} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
      <g className={s.turning} style={turned(turn)}>
        <path className={s.track} d={arcPath(angleOf(360), angleOf(1440), RADIUS)} />
        {HOURS.map((hour) => {
          const angle = angleOf(hour * 60)
          const from = pointAt(angle, RADIUS + 27)
          const to = pointAt(angle, RADIUS + (hour % 3 === 0 ? 39 : 33))
          const label = pointAt(angle, RADIUS + 52)
          return (
            <g key={hour}>
              <line className={s.hourMark} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
              {hour % 3 === 0 && (
                <g transform={`translate(${label.x} ${label.y})`}>
                  <text className={s.hourLabel} style={turned(-turn)} dy="0.35em">
                    {hour}
                  </text>
                </g>
              )}
            </g>
          )
        })}

        {agenda.map((task, index) => {
          const from = angleOf(task.start) + 0.5
          const to = angleOf(task.start + task.minutes) - 0.5
          const badge = pointAt((from + to) / 2, RADIUS)
          const share = task.done ? 1 : shareOf(task)
          return (
            // The agenda beside the ring does the same for the keyboard and a screen reader.
            <g
              key={`${task.id}-${task.start}-${task.minutes}`}
              className={cx(s.arc, placing?.id === task.id && s.arcHeld)}
              data-category={task.category}
              data-selected={task.id === selectedId}
              onClick={() => onSelect(task.id)}
              {...grab(task)}
            >
              {task.id === selectedId && (
                <path className={s.arcGlow} d={arcPath(from, to, RADIUS)} />
              )}
              <path className={s.arcPlan} d={arcPath(from, to, RADIUS)} pathLength={1} />
              {share > 0 && (
                <path
                  className={s.arcDone}
                  d={arcPath(from, to, RADIUS)}
                  pathLength={1}
                  style={{ strokeDashoffset: 1 - share }}
                />
              )}
              <g transform={`translate(${badge.x} ${badge.y})`}>
                <g className={s.turning} style={turned(-turn)}>
                  <circle className={s.arcBadge} r={task.minutes < 30 ? 9 : 12} />
                  <text className={s.arcNumber} dy="0.36em">
                    {index + 1}
                  </text>
                </g>
              </g>
            </g>
          )
        })}

        {placing !== null && placingTask !== undefined && placing.start !== null && (
          <path
            className={cx(s.ghost, placingConflict !== undefined && s.ghostWrong)}
            d={piecePath(
              angleOf(placing.start),
              angleOf(placing.start + placingTask.minutes),
              RADIUS - BAND / 2 - 4,
              RADIUS + BAND / 2 + 4,
            )}
          />
        )}

        <g className={s.sweep} style={turned(angleOf(tide.now / 60))}>
          <line
            className={s.now}
            x1={CENTRE}
            x2={CENTRE}
            y1={CENTRE - RADIUS - 32}
            y2={CENTRE - RADIUS + 26}
          />
        </g>
        {sessionTask !== undefined && sessionTask.start !== null && (
          <g
            className={s.sweep}
            style={turned(angleOf(sessionTask.start + sessionTask.focused / 60))}
            data-category={sessionTask.category}
          >
            <line
              className={s.hand}
              x1={CENTRE}
              x2={CENTRE}
              y1={CENTRE - RADIUS + 92}
              y2={CENTRE - RADIUS - 20}
            />
            <circle className={s.handEnd} cx={CENTRE} cy={CENTRE - RADIUS + 92} r="6" />
          </g>
        )}
      </g>
    </svg>
  )
}

/** What the selected task is doing at this time of day, in a few words. */
const standingOf = (task: Task, now: number) => {
  if (task.done) return "Done"
  if (task.start === null) return "Not on the ring yet"
  if (now < task.start) return `Starts in ${lengthOf(Math.ceil(task.start - now))}`
  return now < task.start + task.minutes ? "Under way" : "Still open"
}

/** The middle of the ring: one large readout of what is happening. */
function Readout({
  task,
  tide,
  slider,
}: {
  readonly task: Task | undefined
  readonly tide: Tide
  readonly slider: RefObject<HTMLDivElement | null>
}) {
  const { placing, placingTask, placingConflict, session } = tide
  if (placing !== null && placingTask !== undefined) {
    const keys = placing.by === "keys"
    return (
      <div className={s.readout}>
        <p className={s.readLabel}>
          {placing.start === null ? "Hold it over the ring" : "Lands at"}
        </p>
        <div
          ref={slider}
          className={s.numeral}
          data-wrong={placingConflict !== undefined}
          {...(keys ? placingSlider(tide, "horizontal") : {})}
        >
          <Digits
            value={
              placing.start === null ? timerOf(placingTask.minutes * 60) : timeOf(placing.start)
            }
          />
        </div>
        <p className={s.readTask}>
          {placingConflict === undefined ? placingTask.title : `Overlaps ${placingConflict.title}`}
        </p>
        <div className={s.readButtons}>
          {keys && (
            <>
              <button type="button" className={s.round} onClick={() => tide.nudge(-15)}>
                −15<span className={s.unit}> min</span>
              </button>
              <button type="button" className={s.pill} onClick={tide.land}>
                Put down
              </button>
              <button type="button" className={s.round} onClick={() => tide.nudge(15)}>
                +15<span className={s.unit}> min</span>
              </button>
              <button
                type="button"
                className={s.round}
                onClick={tide.letGo}
                aria-label="Cancel the move"
              >
                <IconX size={18} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>
    )
  }
  if (task === undefined)
    return (
      <div className={s.readout}>
        <p className={s.readLabel}>Now</p>
        <div className={s.numeral}>
          <Digits value={timeOf(tide.now / 60)} />
        </div>
        <p className={s.readTask}>Choose a task to focus on</p>
        <div className={s.readButtons} />
      </div>
    )
  const active = session?.id === task.id
  const running = active && session.running
  const left = leftOf(task)
  return (
    <div className={s.readout}>
      <p className={s.readLabel}>
        {left === 0
          ? "Time is up"
          : running
            ? "Time left"
            : active
              ? "Paused"
              : standingOf(task, tide.now / 60)}
      </p>
      <div className={s.numeral} role="timer" aria-label="Time left">
        <Digits value={timerOf(left)} />
      </div>
      <p className={s.readTask}>{task.title}</p>
      <div className={s.readButtons}>
        {left === 0 ? (
          <>
            {!task.done && (
              <button type="button" className={s.pill} onClick={() => tide.complete(task.id, true)}>
                <IconCheck size={18} aria-hidden="true" /> Mark done
              </button>
            )}
            <button type="button" className={s.round} onClick={() => tide.extend(task.id)}>
              +15 min
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={s.pill}
              onClick={() => (running ? tide.pause() : tide.start(task.id))}
            >
              {running ? (
                <IconPlayerPauseFilled size={16} aria-hidden="true" />
              ) : (
                <IconPlayerPlayFilled size={16} aria-hidden="true" />
              )}
              {running ? "Pause" : active ? "Resume" : "Start focus"}
            </button>
            {active && (
              <button type="button" className={s.round} onClick={tide.stop}>
                <IconPlayerStopFilled size={14} aria-hidden="true" /> Stop
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function Details({
  task,
  tide,
  editor,
  onPlace,
}: {
  readonly task: Task | undefined
  readonly tide: Tide
  readonly editor: Editor
  readonly onPlace: (id: string) => void
}) {
  if (task === undefined)
    return (
      <section className={s.details} aria-label="Selected task">
        <p className={s.quiet}>Choose a task to see it here.</p>
      </section>
    )
  return (
    <section className={s.details} aria-labelledby="details-title">
      <h2 id="details-title">{task.title}</h2>
      <dl>
        <div>
          <dt>Kind</dt>
          <dd>
            {mark(task.category)} {CATEGORIES[task.category]}
          </dd>
        </div>
        <div>
          <dt>Planned</dt>
          <dd>{task.start === null ? lengthOf(task.minutes) : spanOf(task.start, task.minutes)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>
            {lengthOf(Math.floor(task.focused / 60))} of {lengthOf(task.minutes)}
          </dd>
        </div>
      </dl>
      <Group className={s.actions} label={`Change ${task.title}`}>
        {tide.session !== null && tide.session.id !== task.id && (
          <button type="button" onClick={() => tide.start(task.id)}>
            <IconPlayerPlayFilled size={18} aria-hidden="true" /> Focus
          </button>
        )}
        <button type="button" onClick={() => tide.complete(task.id, !task.done)}>
          <IconCheck size={18} aria-hidden="true" /> {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={() => onPlace(task.id)}>
          <IconRotateClockwise size={18} aria-hidden="true" />{" "}
          {task.start === null ? "Place" : "Move"}
        </button>
        <button type="button" onClick={() => editor.show(task)}>
          <IconPencil size={18} aria-hidden="true" /> Edit
        </button>
        {task.start !== null && (
          <button type="button" onClick={() => tide.shelve(task.id)}>
            <IconArrowBackUp size={18} aria-hidden="true" /> Unschedule
          </button>
        )}
        <button type="button" onClick={() => tide.remove(task.id)}>
          <IconTrash size={18} aria-hidden="true" /> Remove
        </button>
      </Group>
    </section>
  )
}

const SMALL = 44

function SmallRing({ share }: { readonly share: number }) {
  return (
    <svg className={s.smallRing} viewBox="0 0 100 100" aria-hidden="true">
      <circle className={s.smallTrack} cx="50" cy="50" r={SMALL} />
      <circle
        className={s.smallFill}
        cx="50"
        cy="50"
        r={SMALL}
        pathLength={1}
        style={{ strokeDashoffset: 1 - share }}
      />
    </svg>
  )
}

function DayDetail({ day }: { readonly day: PastDay }) {
  return (
    <div className={s.pastDay}>
      <div>
        <h3>
          {day.date.weekday} {day.date.day}
        </h3>
        <p className={s.pastFigure}>{lengthOf(day.focused)}</p>
        <p className={s.quiet}>
          focused of {lengthOf(day.planned)} planned, {day.done} of {day.tasks.length} tasks done
        </p>
      </div>
      <ul>
        {day.tasks.map((task) => (
          <li key={task.title} data-category={task.category}>
            {mark(task.category)}
            <span className={s.pastTitle}>
              {task.title}
              {!task.done && <span className={s.quiet}> (left open)</span>}
            </span>
            <span className={s.pastBar} aria-hidden="true">
              <span style={{ width: `${(task.minutes / 120) * 100}%` }} className={s.pastPlan}>
                <span style={{ width: `${(task.focused / task.minutes) * 100}%` }} />
              </span>
            </span>
            <span className={s.pastTime}>
              {task.focused} of {task.minutes} min
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Week({ today }: { readonly today: string }) {
  const days = lastWeek(today)
  const totals = weekTotals(days)
  return (
    <div className={s.week}>
      <header>
        <h2>Last week</h2>
        <p>
          {lengthOf(totals.focused)} focused of {lengthOf(totals.planned)} planned, and{" "}
          {totals.done} of {totals.tasks} tasks done. {totals.best?.date.weekday} was the fullest
          day.
        </p>
      </header>
      <Tabs.Root defaultValue={totals.best?.date.weekday ?? "Monday"}>
        <Tabs.List className={s.rings} aria-label="Days of last week">
          {days.map((day) => (
            <Tabs.Tab key={day.date.weekday} value={day.date.weekday} className={s.ringTab}>
              <span className={s.ringFace}>
                <SmallRing share={day.focused / day.planned} />
                <span className={s.ringShare}>
                  {Math.round((day.focused / day.planned) * 100)}%
                </span>
              </span>
              <span>
                {day.date.weekday.slice(0, 3)} {day.date.day}
              </span>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {days.map((day) => (
          <Tabs.Panel key={day.date.weekday} value={day.date.weekday} className={s.ringPanel}>
            <DayDetail day={day} />
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </div>
  )
}

export function Nocturne({ builtOn }: { readonly builtOn: string }) {
  const tide = useTide({ pool: "the unscheduled list", snaps: false })
  const today = useToday(builtOn)
  const date = datePartsOf(today)
  const editor = useEditor()
  const root = useRef<HTMLDivElement>(null)
  const face = useRef<HTMLDivElement>(null)
  const slider = useRef<HTMLDivElement>(null)
  const [view, setView] = useState("day")
  const [selectedId, setSelectedId] = useState<string | undefined>("t4")

  const { tasks, placing, placingTask, notice } = tide
  const agenda = agendaOf(tasks)
  const waiting = tasks.filter(({ start }) => start === null)
  const selected = tasks.find(({ id }) => id === selectedId)

  // The ring turns until the middle of the selected task is at the top.
  const [turn, setTurn] = useState(() => -angleOf(10 * 60 + 45))
  const target =
    selected === undefined || selected.start === null
      ? turn
      : nearestTurn(turn, -angleOf(selected.start + selected.minutes / 2))
  if (Math.abs(target - turn) > 0.01) setTurn(target)

  const drag = useDrag({
    tide,
    scrollsPage: true,
    hold: { x: 24, y: -16 },
    locate: (x, y) => {
      const box = face.current?.getBoundingClientRect()
      if (box === undefined || box.width === 0) return null
      const scale = SIZE / box.width
      const dx = (x - box.left - box.width / 2) * scale
      const dy = (y - box.top - box.height / 2) * scale
      const distance = Math.hypot(dx, dy)
      if (distance < 70 || distance > 350) return null
      return minutesAt((Math.atan2(dx, -dy) * 180) / Math.PI - turn)
    },
    onPickUp: () => face.current?.scrollIntoView({ block: "nearest" }),
    onDrop: (task) => setSelectedId(task.id),
  })

  const byKeys = placing?.by === "keys"
  useEffect(() => {
    if (byKeys) slider.current?.focus({ preventScroll: true })
  }, [byKeys])

  const place = (id: string) => {
    setSelectedId(id)
    tide.pickUp(id, "keys")
    face.current?.scrollIntoView({
      block: "nearest",
      behavior: prefersStill() ? "instant" : "smooth",
    })
  }

  return (
    <div ref={root} className={s.root}>
      <main>
        <Tabs.Root value={view} onValueChange={(value: string) => setView(value)}>
          <header className={s.head}>
            <h1>
              {date.weekday} {date.day} {date.month}
            </h1>
            <Tabs.List className={s.views} aria-label="Views">
              <Tabs.Tab value="day" className={s.viewTab}>
                Day
              </Tabs.Tab>
              <Tabs.Tab value="week" className={s.viewTab}>
                Week
              </Tabs.Tab>
              <Tabs.Indicator className={s.viewMark} />
            </Tabs.List>
            <button type="button" className={s.add} onClick={() => editor.show()}>
              <IconPlus size={18} aria-hidden="true" /> Add task
            </button>
          </header>

          <Tabs.Panel value="day" className={s.day}>
            <section className={s.waiting} aria-labelledby="waiting-title" data-pool="">
              <h2 id="waiting-title">Unscheduled</h2>
              {waiting.length === 0 ? (
                <p className={s.quiet}>
                  Everything is on the ring. Drag an arc here to take it off.
                </p>
              ) : (
                <ul>
                  {waiting.map((task) => (
                    <li
                      key={task.id}
                      className={cx(s.waitingRow, drag.held?.id === task.id && s.rowHeld)}
                      data-selected={task.id === selectedId}
                      {...drag.grab(task)}
                    >
                      <span className={s.grip} data-grip="" aria-hidden="true">
                        <IconGripVertical size={18} />
                      </span>
                      <button
                        type="button"
                        className={s.rowMain}
                        data-task={task.id}
                        aria-pressed={task.id === selectedId}
                        onClick={() => setSelectedId(task.id)}
                      >
                        {mark(task.category)}
                        <span className={s.rowText}>
                          <span className={cx(s.rowTitle, task.done && s.struck)}>
                            {task.title}
                          </span>
                          <span className={s.quiet}>
                            {lengthOf(task.minutes)}
                            {task.done && ", done"}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className={s.rowPlace}
                        aria-label={`Place ${task.title}`}
                        title="Place on the ring"
                        data-no-drag=""
                        onClick={() => place(task.id)}
                      >
                        <IconRotateClockwise size={18} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className={s.hint}>Drag a task to its hour on the ring.</p>
            </section>

            <section className={s.centre} aria-label="The ring">
              <div className={s.face} ref={face}>
                <Dial
                  agenda={agenda}
                  tide={tide}
                  turn={turn}
                  selectedId={selected?.id}
                  grab={drag.grab}
                  onSelect={setSelectedId}
                />
                <Readout task={tide.sessionTask ?? selected} tide={tide} slider={slider} />
              </div>
            </section>

            <div className={s.side}>
              <section aria-labelledby="agenda-title" className={s.agenda}>
                <h2 id="agenda-title">Agenda</h2>
                <ol>
                  {agenda.map((task, index) => (
                    <li key={task.id}>
                      <button
                        type="button"
                        data-task={task.id}
                        data-category={task.category}
                        aria-pressed={task.id === selectedId}
                        onClick={() => setSelectedId(task.id)}
                      >
                        <span className={s.number}>{index + 1}</span>
                        <span className={s.time}>{timeOf(task.start)}</span>
                        <span className={cx(s.rowTitle, task.done && s.struck)}>{task.title}</span>
                        {task.done && <IconCheck size={16} aria-label="done" />}
                      </button>
                    </li>
                  ))}
                </ol>
              </section>
              <Details task={selected} tide={tide} editor={editor} onPlace={place} />
            </div>
          </Tabs.Panel>

          <Tabs.Panel value="week">
            <Week today={today} />
          </Tabs.Panel>
        </Tabs.Root>

        <footer className={s.foot}>
          <div className={s.notice} data-problem={notice?.problem ?? false}>
            <p>
              <output>{notice?.text}</output>
            </p>
            {notice?.removed !== undefined && (
              <button type="button" data-undo="" onClick={tide.restore}>
                Undo
              </button>
            )}
          </div>
          <label htmlFor="speed">
            <Switch.Root
              id="speed"
              checked={tide.fast}
              onCheckedChange={tide.setFast}
              className={s.toggle}
            >
              <Switch.Thumb className={s.thumb} />
            </Switch.Root>
            Clock 60 times faster
          </label>
        </footer>
      </main>

      {drag.held !== null && placingTask !== undefined && (
        <div ref={drag.copy} className={s.copy} aria-hidden="true">
          {mark(placingTask.category)} {placingTask.title}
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
        unscheduled="Unscheduled"
      />
    </div>
  )
}
