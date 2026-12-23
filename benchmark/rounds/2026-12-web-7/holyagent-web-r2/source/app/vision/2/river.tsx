"use client"

import { Toolbar } from "@base-ui/react/toolbar"
import {
  IconArrowBackUp,
  IconArrowsHorizontal,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconGripVertical,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconTrash,
} from "@tabler/icons-react"
import { useEffect, useRef } from "react"

import {
  CATEGORY_NAMES,
  type CategoryId,
  DAY_MINUTES,
  DAY_START,
  HOURS,
  scheduledOf,
  summarize,
  type Task,
  TODAY,
  waitingOf,
} from "../../tide/data"
import { TaskEditor, useEditor } from "../../tide/editor"
import { glide, useMedia, useShuffle, useView } from "../../tide/hooks"
import { CarryBar, CATEGORY_ICONS, FastClock, Notice } from "../../tide/parts"
import { type Tide, useTide } from "../../tide/store"
import { clock, length, progress, readout, span } from "../../tide/time"
import { type Mover, useMove } from "../../tide/use-move"
import { WeekSheet } from "./week-sheet"

import s from "./river.module.css"

const VIEWS = ["day", "week"] as const

const leftOf = (minute: number) => `${((minute - DAY_START) / DAY_MINUTES) * 100}%`
const widthOf = (minutes: number) => `${(minutes / DAY_MINUTES) * 100}%`

const Mark = ({
  category,
  size = 18,
}: {
  readonly category: CategoryId
  readonly size?: number
}) => {
  const Icon = CATEGORY_ICONS[category]
  return <Icon aria-hidden="true" size={size} stroke={1.75} />
}

const Water = ({ tide, mover }: { readonly tide: Tide; readonly mover: Mover }) => {
  const { move } = mover
  const now = tide.seconds / 60
  const tasks = scheduledOf(tide.tasks)
  return (
    <div className={s.track} data-track="">
      <div className={s.hours} aria-hidden="true">
        {HOURS.map((hour) => (
          <span key={hour} style={{ left: leftOf(hour * 60) }}>
            {now < hour * 60 - 8 || now > hour * 60 + 30 ? clock(hour * 60) : ""}
          </span>
        ))}
      </div>
      <div className={s.water} aria-hidden="true">
        <div className={s.waveBack} />
      </div>
      <div aria-hidden="true">
        {tasks.map((task) => (
          <span
            key={task.id}
            className={s.depth}
            style={{ left: leftOf(task.start), width: widthOf(task.minutes) }}
          >
            <span style={{ transform: `translateX(${(progress(task) - 1) * 100}%)` }} />
          </span>
        ))}
      </div>
      <ol className={s.blocks} aria-label="Tasks along the day">
        {tasks.map((task) => (
          <li
            key={task.id}
            className={s.block}
            data-category={task.category}
            data-selected={tide.selected?.id === task.id ? "" : undefined}
            data-done={task.done ? "" : undefined}
            style={{ left: leftOf(task.start), width: widthOf(task.minutes) }}
            {...mover.taskProps(task)}
          >
            <button
              type="button"
              aria-pressed={tide.selected?.id === task.id}
              title={task.minutes <= 30 ? task.title : undefined}
              onClick={() => tide.select(tide.selected?.id === task.id ? null : task.id)}
            >
              <span className={s.blockMark}>
                {task.done ? (
                  <IconCheck aria-hidden="true" size={18} stroke={2.5} />
                ) : (
                  <Mark category={task.category} />
                )}
              </span>
              <span className={s.blockTitle}>{task.title}</span>
              <span className="sr-only">
                , {CATEGORY_NAMES[task.category]}
                {task.done ? ", done" : ""},{" "}
              </span>
              <span className={s.blockTime}>{span(task.start, task.minutes)}</span>
            </button>
          </li>
        ))}
      </ol>
      {move !== null && move.start !== null && (
        <div
          className={s.berth}
          data-preview=""
          style={{ left: leftOf(move.start), width: widthOf(move.task.minutes) }}
        >
          <span>{span(move.start, move.task.minutes)}</span>
        </div>
      )}
      <div className={s.waveFront} aria-hidden="true" />
      {now <= DAY_START + DAY_MINUTES && (
        <div className={s.now} style={{ left: leftOf(now) }}>
          <span>
            <span className="sr-only">Now </span>
            {clock(tide.minute)}
          </span>
        </div>
      )}
    </div>
  )
}

/** What can be done with the selected task, in a row that keeps its place when nothing is. */
const Actions = ({
  tide,
  mover,
  onEdit,
}: {
  readonly tide: Tide
  readonly mover: Mover
  readonly onEdit: (task: Task) => void
}) => {
  const task = tide.selected
  if (task === null)
    return (
      <p className={s.actionsEmpty}>
        Choose a task to act on it, or drag one from the shelf onto the water.
      </p>
    )
  const running = tide.isRunning(task.id)
  return (
    <Toolbar.Root className={s.actions} aria-label={`Actions for ${task.title}`}>
      <p className={s.actionsTitle}>
        <strong>{task.title}</strong>
        <span>{task.start === null ? length(task.minutes) : span(task.start, task.minutes)}</span>
      </p>
      <Toolbar.Group className={s.actionsGroup}>
        <Toolbar.Button onClick={() => tide.toggleDone(task.id)}>
          <IconCheck aria-hidden="true" size={20} />
          {task.done ? "Not done" : "Done"}
        </Toolbar.Button>
        <Toolbar.Button onClick={() => (running ? tide.pause() : tide.start(task.id))}>
          {running ? (
            <IconPlayerPause aria-hidden="true" size={20} />
          ) : (
            <IconPlayerPlay aria-hidden="true" size={20} />
          )}
          {running ? "Pause" : "Focus"}
        </Toolbar.Button>
        <Toolbar.Button {...mover.gripProps(task)}>
          <IconArrowsHorizontal aria-hidden="true" size={20} />
          Move
        </Toolbar.Button>
        {task.start !== null && (
          <Toolbar.Button onClick={() => tide.unplace(task.id)}>
            <IconArrowBackUp aria-hidden="true" size={20} />
            To shelf
          </Toolbar.Button>
        )}
        <Toolbar.Button onClick={() => onEdit(task)}>
          <IconPencil aria-hidden="true" size={20} />
          Edit
        </Toolbar.Button>
        <Toolbar.Button onClick={() => tide.remove(task.id)}>
          <IconTrash aria-hidden="true" size={20} />
          Remove
        </Toolbar.Button>
      </Toolbar.Group>
    </Toolbar.Root>
  )
}

const FocusCard = ({ tide }: { readonly tide: Tide }) => {
  const { focus: task, timer } = tide
  if (task === null)
    return (
      <section className={s.focus} aria-labelledby="focus-title">
        <h2 id="focus-title" className={s.heading}>
          Focus
        </h2>
        <p className={s.lead}>Choose a task on the water or the shelf to focus on it.</p>
      </section>
    )
  const { value, over } = readout(task)
  const running = timer?.running === true
  return (
    <section className={s.focus} aria-labelledby="focus-title">
      <div className={s.focusHead}>
        <div>
          <h2 id="focus-title" className={s.heading}>
            {task.title}
          </h2>
          <p className={s.lead}>
            {task.start === null
              ? `${length(task.minutes)}, not on the water yet`
              : `Planned ${span(task.start, task.minutes)}`}
          </p>
        </div>
        <p className={s.timer}>
          <span role="timer" data-long={value.length > 5 ? "" : undefined}>
            {value}
          </span>
          <small>{over ? "over the plan" : running ? "left, running" : "left"}</small>
        </p>
      </div>
      <div className={s.tank} data-running={running ? "" : undefined}>
        <div
          className={s.tankWater}
          style={{ transform: `translateX(${(progress(task) - 1) * 100}%)` }}
          aria-hidden="true"
        />
        <p>
          <span>{length(Math.floor(task.focused / 60))} focused</span>
          <span>of {length(task.minutes)}</span>
        </p>
      </div>
      <div className={s.focusControls}>
        {running ? (
          <button type="button" className={s.primary} onClick={tide.pause}>
            <IconPlayerPause aria-hidden="true" size={20} /> Pause
          </button>
        ) : (
          <button type="button" className={s.primary} onClick={() => tide.start(task.id)}>
            <IconPlayerPlay aria-hidden="true" size={20} />
            {timer === null ? "Start focus" : "Resume"}
          </button>
        )}
        <button type="button" className={s.soft} disabled={timer === null} onClick={tide.stop}>
          <IconPlayerStop aria-hidden="true" size={20} /> Stop
        </button>
        <FastClock tide={tide} className={s.fast} />
      </div>
    </section>
  )
}

/** The whole of vision 2. */
export const River = ({ fonts }: { readonly fonts: string }) => {
  const tide = useTide()
  const editor = useEditor()
  const [view, setView] = useView(VIEWS, "day")
  const narrow = useMedia("(max-width: 820px)")
  const band = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLUListElement>(null)
  const shelfArea = useRef<HTMLElement>(null)
  const waiting = waitingOf(tide.tasks)
  const today = summarize(scheduledOf(tide.tasks))

  const mover = useMove({
    tide,
    onClash: "nearest",
    scroller: () => band.current,
    settle: { duration: 420, easing: "cubic-bezier(0.22, 0.7, 0.24, 1)" },
    spotAt: (x, y) => {
      const area = band.current?.getBoundingClientRect()
      const track = band.current?.querySelector("[data-track]")?.getBoundingClientRect()
      if (area === undefined || track === undefined) return null
      if (y >= area.top - 30 && y <= area.bottom + 16)
        return DAY_START + ((x - track.left) / track.width) * DAY_MINUTES
      const bank = shelfArea.current?.getBoundingClientRect()
      return bank !== undefined &&
        x >= bank.left &&
        x <= bank.right &&
        y >= bank.top &&
        y <= bank.bottom
        ? "waiting"
        : null
    },
  })

  useShuffle(shelf, waiting.map((task) => task.id).join(), {
    duration: 420,
    easing: "cubic-bezier(0.22, 0.7, 0.24, 1)",
  })

  const flow = (hours: number) => {
    const box = band.current
    box?.scrollBy({ left: (hours * 60 * box.scrollWidth) / DAY_MINUTES, behavior: glide() })
  }
  const toNow = (behavior: ScrollBehavior) => {
    const box = band.current
    if (box === null) return
    const x = ((tide.minute - DAY_START) / DAY_MINUTES) * box.scrollWidth
    box.scrollTo({ left: x - box.clientWidth * 0.36, behavior })
  }

  useEffect(() => {
    toNow("instant")
    // The band opens at the present moment, once.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const running = tide.timer?.running === true

  return (
    <div className={`${s.root} ${s.theme} ${fonts}`}>
      <header className={s.header}>
        <h1 className={s.date}>
          {TODAY.weekday}, {TODAY.date} {TODAY.month}
        </h1>
        <button type="button" className={s.soft} onClick={() => setView("week", "once")}>
          <IconRipple aria-hidden="true" size={20} /> Week in review
        </button>
        <div className={s.flow}>
          <button type="button" className={s.soft} onClick={() => flow(-2)}>
            <IconChevronLeft aria-hidden="true" size={20} /> Earlier
          </button>
          <button type="button" className={s.soft} onClick={() => toNow(glide())}>
            Now
          </button>
          <button type="button" className={s.soft} onClick={() => flow(2)}>
            Later <IconChevronRight aria-hidden="true" size={20} />
          </button>
        </div>
        <div className={s.plan}>
          <div className={s.planLine} aria-hidden="true">
            <span style={{ transform: `scaleX(${today.share})` }} />
          </div>
          <p>
            {length(today.focused)} focused of {length(today.planned)} planned, {today.done} of{" "}
            {today.count} tasks done
          </p>
        </div>
      </header>

      <main className={s.main}>
        <section className={s.river} aria-label="The day">
          <div ref={band} className={s.band}>
            <Water tide={tide} mover={mover} />
          </div>
          <div className={s.actionsRow}>
            <Actions tide={tide} mover={mover} onEdit={editor.editTask} />
          </div>
        </section>

        <section
          ref={shelfArea}
          className={s.shelf}
          aria-labelledby="shelf-title"
          data-target={mover.move?.overWaiting ? "" : undefined}
        >
          <div className={s.shelfHead}>
            <h2 id="shelf-title" className={s.heading}>
              On the shelf
            </h2>
            <button type="button" className={s.soft} onClick={editor.addTask}>
              <IconPlus aria-hidden="true" size={20} /> Add task
            </button>
          </div>
          <ul ref={shelf} className={s.chips}>
            {waiting.map((task) => (
              <li
                key={task.id}
                className={s.chip}
                data-category={task.category}
                data-selected={tide.selected?.id === task.id ? "" : undefined}
                data-done={task.done ? "" : undefined}
                {...mover.taskProps(task)}
              >
                <button
                  type="button"
                  className={s.chipName}
                  aria-pressed={tide.selected?.id === task.id}
                  onClick={() => tide.select(tide.selected?.id === task.id ? null : task.id)}
                >
                  <span className={s.chipMark}>
                    <Mark category={task.category} />
                  </span>
                  <span className={s.chipTitle}>{task.title}</span>
                  <span className="sr-only">, {CATEGORY_NAMES[task.category]}, </span>
                  <span className={s.chipLength}>{length(task.minutes)}</span>
                </button>
                <button {...mover.gripProps(task)} className={s.grip}>
                  <IconGripVertical aria-hidden="true" size={18} />
                </button>
              </li>
            ))}
          </ul>
          {waiting.length === 0 && (
            <p className={s.lead}>The shelf is clear. Add a task to plan more of the day.</p>
          )}
        </section>

        <FocusCard tide={tide} />
      </main>

      {narrow && tide.timed !== null && (
        <aside className={s.mini} aria-label="Focus timer">
          <span className={s.miniWater} aria-hidden="true">
            <span style={{ transform: `scaleX(${progress(tide.timed)})` }} />
          </span>
          <span className={s.miniText}>
            <strong>{readout(tide.timed).value}</strong>
            <span>{tide.timed.title}</span>
          </span>
          <button
            type="button"
            className={s.round}
            aria-label={running ? "Pause focus" : "Resume focus"}
            onClick={() => (running ? tide.pause() : tide.start(tide.timed?.id ?? ""))}
          >
            {running ? (
              <IconPlayerPause aria-hidden="true" size={22} />
            ) : (
              <IconPlayerPlay aria-hidden="true" size={22} />
            )}
          </button>
        </aside>
      )}

      {mover.move?.by === "pointer" && (
        <div
          ref={mover.ghostRef}
          className={s.ghost}
          data-category={mover.move.task.category}
          aria-hidden="true"
        >
          <Mark category={mover.move.task.category} /> {mover.move.task.title}
        </div>
      )}
      <CarryBar mover={mover} className={s.notice} />
      <Notice tide={tide} className={s.notice} />
      <WeekSheet
        tide={tide}
        theme={`${s.theme} ${fonts}`}
        open={view === "week"}
        onOpenChange={(open) => setView(open ? "week" : "day", "once")}
      />
      <TaskEditor
        tide={tide}
        editor={editor}
        theme={`${s.theme} ${s.editor} ${fonts}`}
        lengthAs="slide"
        mark={(category) => <Mark category={category} />}
      />
    </div>
  )
}
