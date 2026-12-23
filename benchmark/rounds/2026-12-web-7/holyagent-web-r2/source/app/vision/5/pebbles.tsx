"use client"

import {
  IconArrowBackUp,
  IconBottle,
  IconCheck,
  IconGripVertical,
  IconPencil,
  IconPlus,
  IconRipple,
  IconStack2,
  IconTargetArrow,
  IconTrash,
  type TablerIcon,
} from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

import {
  CATEGORY_NAMES,
  scheduledOf,
  summarize,
  type Task,
  TODAY,
  waitingOf,
} from "../../tide/data"
import { TaskEditor, useEditor } from "../../tide/editor"
import { glide, useMedia, useShuffle, useView } from "../../tide/hooks"
import { CarryBar, FastClock, Notice } from "../../tide/parts"
import { type Tide, useTide } from "../../tide/store"
import { clock, length, nextFree, readout, span } from "../../tide/time"
import { type Mover, useMove } from "../../tide/use-move"
import { Jar } from "./jar"
import { Pebble, sizeIn } from "./pebble"
import { type Bed, minuteOf, Stream, yOf } from "./stream"
import { WeekStacks } from "./week-stacks"

import s from "./pebbles.module.css"

const VIEWS = ["pile", "stream", "jar", "week"] as const
type View = (typeof VIEWS)[number]

const TABS: Readonly<Record<View, { readonly name: string; readonly icon: TablerIcon }>> = {
  pile: { name: "Pile", icon: IconStack2 },
  stream: { name: "Stream", icon: IconRipple },
  jar: { name: "Jar", icon: IconBottle },
  week: { name: "Week", icon: IconTargetArrow },
}

const WIDE_BED: Bed = { middle: 124, sway: 22, width: 98 }
const SLIM_BED: Bed = { middle: 106, sway: 14, width: 76 }

const SPRING = { duration: 520, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" }
const DROPPED = { opacity: 0, transform: "translateY(-34px) scale(0.8)" }
/** How long the last pebble of the opening takes to land. */
const OPENING_MS = 850

const JarPanel = ({
  tide,
  mover,
  onEdit,
}: {
  readonly tide: Tide
  readonly mover: Mover
  readonly onEdit: (task: Task) => void
}) => {
  const { focus: task, timer } = tide
  const picked = tide.selected ?? task
  const running = timer?.running === true
  if (task === null || picked === null)
    return (
      <>
        <Jar task={null} running={false} />
        <p className={s.card}>The jar is empty. Choose a pebble to fill it.</p>
      </>
    )
  const { value, over } = readout(task)
  const free =
    picked.start === null ? nextFree(tide.tasks, tide.minute, picked.minutes, picked.id) : null
  return (
    <>
      <Jar task={task} running={running} />
      <div className={s.card}>
        <p className={s.timer}>
          <span role="timer" data-long={value.length > 5 ? "" : undefined}>
            {value}
          </span>
          <small>{over ? "over" : "left"}</small>
        </p>
        <p className={s.timed}>{task.title}</p>
        <p className={s.share}>
          {length(Math.floor(task.focused / 60))} of {length(task.minutes)} in the jar
          {timer !== null && !running && ", paused"}
        </p>
        <div className={s.jarButtons}>
          {running ? (
            <button type="button" className={s.primary} onClick={tide.pause}>
              Pause
            </button>
          ) : (
            <button type="button" className={s.primary} onClick={() => tide.start(task.id)}>
              {timer === null ? "Start focus" : "Resume"}
            </button>
          )}
          <button type="button" className={s.plain} disabled={timer === null} onClick={tide.stop}>
            Stop
          </button>
        </div>
      </div>
      <section className={s.picked} aria-label={`Actions for ${picked.title}`}>
        {picked.id !== task.id && (
          <>
            <h3>{picked.title}</h3>
            <button type="button" onClick={() => tide.start(picked.id)}>
              <IconBottle aria-hidden="true" size={18} /> Focus on this
            </button>
          </>
        )}
        <button type="button" onClick={() => tide.toggleDone(picked.id)}>
          <IconCheck aria-hidden="true" size={18} /> {picked.done ? "Not done" : "Done"}
        </button>
        <button type="button" onClick={() => onEdit(picked)}>
          <IconPencil aria-hidden="true" size={18} /> Edit
        </button>
        {free !== null && (
          <button type="button" onClick={() => tide.place(picked.id, free)}>
            <IconRipple aria-hidden="true" size={18} /> At {clock(free)}
          </button>
        )}
        {picked.start !== null && (
          <button type="button" onClick={() => tide.unplace(picked.id)}>
            <IconArrowBackUp aria-hidden="true" size={18} /> To pile
          </button>
        )}
        <button type="button" onClick={() => tide.remove(picked.id)}>
          <IconTrash aria-hidden="true" size={18} /> Remove
        </button>
      </section>
      <FastClock tide={tide} className={s.fast}>
        Fast clock, a minute a second
      </FastClock>
      {mover.move !== null && <span className="sr-only">Moving {mover.move.task.title}</span>}
    </>
  )
}

/** The whole of vision 5. */
export const Pebbles = ({ font }: { readonly font: string }) => {
  const tide = useTide()
  const editor = useEditor()
  const [view, setView] = useView<View>(VIEWS, "stream")
  const narrow = useMedia("(max-width: 719px)")
  const stream = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLUListElement>(null)
  const trayArea = useRef<HTMLElement>(null)
  const waiting = waitingOf(tide.tasks)
  const today = summarize(scheduledOf(tide.tasks))

  const mover = useMove({
    tide,
    onClash: "nearest",
    scroller: () => stream.current,
    settle: SPRING,
    spotAt: (x, y) => {
      const area = stream.current?.getBoundingClientRect()
      const track = stream.current?.querySelector("[data-track]")?.getBoundingClientRect()
      if (area === undefined || track === undefined) return null
      if (x >= area.left && x <= area.right && y >= area.top - 40 && y <= area.bottom + 20)
        return minuteOf(y - track.top)
      const pile = trayArea.current?.getBoundingClientRect()
      return pile !== undefined &&
        pile.width > 0 &&
        x >= pile.left &&
        x <= pile.right &&
        y >= pile.top &&
        y <= pile.bottom
        ? "waiting"
        : null
    },
    onLift: () => setView("stream", "once"),
    onCancel: (task) => {
      if (narrow && task.start === null) setView("pile", "once")
    },
  })

  useShuffle(tray, waiting.map((task) => task.id).join(), SPRING, DROPPED)

  // The pebbles fall into place once, on arrival, and not again when the layout changes.
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), OPENING_MS)
    return () => clearTimeout(timer)
  }, [])

  const toNow = (behavior: ScrollBehavior) => {
    const box = stream.current
    if (box === null) return
    box.scrollTo({ top: yOf(tide.minute) - box.clientHeight * 0.36, behavior })
  }

  const opened = useRef(false)
  useEffect(() => {
    // The stream opens at the present moment, once, however it is first shown.
    if (opened.current || (stream.current?.clientHeight ?? 0) === 0) return
    opened.current = true
    toNow("instant")
  })

  const open = (task: Task) => {
    tide.select(task.id)
    if (narrow) setView("jar")
  }

  return (
    <div
      className={`${s.root} ${s.theme} ${font}`}
      data-view={view}
      data-opening={settled ? undefined : ""}
    >
      <header className={s.header}>
        <h1>
          {TODAY.weekday} {TODAY.date} {TODAY.month}
        </h1>
        <p>
          {length(today.planned)} planned, {length(today.focused)} focused, {today.done} of{" "}
          {today.count} done
        </p>
      </header>

      <main className={s.main}>
        <section
          ref={trayArea}
          className={s.tray}
          aria-labelledby="pile-title"
          data-target={mover.move?.overWaiting ? "" : undefined}
        >
          <div className={s.panelHead}>
            <h2 id="pile-title">Pile</h2>
            <button type="button" className={s.small} onClick={editor.addTask}>
              <IconPlus aria-hidden="true" size={18} stroke={2.5} /> Add task
            </button>
          </div>
          <ul ref={tray} className={s.heap}>
            {waiting.map((task) => (
              <li
                key={task.id}
                className={s.loose}
                data-selected={tide.selected?.id === task.id ? "" : undefined}
                data-done={task.done ? "" : undefined}
                {...mover.taskProps(task)}
              >
                <Pebble
                  id={task.id}
                  category={task.category}
                  size={sizeIn.tray(task.minutes)}
                  done={task.done}
                />
                <div className={s.tag}>
                  <button
                    type="button"
                    className={s.labelName}
                    aria-pressed={tide.selected?.id === task.id}
                    onClick={() => open(task)}
                  >
                    <span className={s.labelTitle}>{task.title}</span>
                    <span className="sr-only">, {CATEGORY_NAMES[task.category]}, </span>
                    <span className={s.labelTime}>{length(task.minutes)}</span>
                  </button>
                  <button {...mover.gripProps(task)} className={s.grip}>
                    <IconGripVertical aria-hidden="true" size={18} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {waiting.length === 0 && (
            <p className={s.card}>Every pebble is in the stream. Add a task to find another.</p>
          )}
        </section>

        <section className={s.stream} aria-labelledby="stream-title">
          <div className={s.panelHead}>
            <h2 id="stream-title">Stream</h2>
            <button type="button" className={s.small} onClick={() => toNow(glide())}>
              Now, {clock(tide.minute)}
            </button>
          </div>
          <div ref={stream} className={s.scroll}>
            <Stream tide={tide} mover={mover} bed={narrow ? SLIM_BED : WIDE_BED} onOpen={open} />
          </div>
        </section>

        <section className={s.jarPanel} aria-labelledby="jar-title">
          <div className={s.panelHead}>
            <h2 id="jar-title">Jar</h2>
          </div>
          <JarPanel tide={tide} mover={mover} onEdit={editor.editTask} />
        </section>

        <section className={s.week} aria-labelledby="week-title">
          <div className={s.panelHead}>
            <h2 id="week-title">Past week</h2>
          </div>
          <WeekStacks tide={tide} />
        </section>
      </main>

      <nav className={s.tabs} aria-label="Views">
        {VIEWS.map((entry) => {
          const { name, icon: Icon } = TABS[entry]
          return (
            <button
              key={entry}
              type="button"
              aria-current={view === entry ? "page" : undefined}
              onClick={() => setView(entry)}
            >
              <Icon aria-hidden="true" size={24} />
              {entry === "jar" && tide.timed !== null ? (
                <span>
                  {name} <b>{readout(tide.timed).value}</b>
                </span>
              ) : (
                <span>{name}</span>
              )}
            </button>
          )
        })}
      </nav>

      {mover.move?.by === "pointer" && (
        <div ref={mover.ghostRef} className={s.ghost} aria-hidden="true">
          <Pebble
            id={mover.move.task.id}
            category={mover.move.task.category}
            size={sizeIn.stream(mover.move.task.minutes)}
          />
          <span>
            {mover.move.task.title}
            {mover.move.start !== null && (
              <b className={s.ghostTime}>{span(mover.move.start, mover.move.task.minutes)}</b>
            )}
          </span>
        </div>
      )}
      <CarryBar mover={mover} className={s.notice} />
      <Notice tide={tide} className={s.notice} />
      <TaskEditor
        tide={tide}
        editor={editor}
        theme={`${s.theme} ${s.editor} ${font}`}
        lengthAs="sizes"
        mark={(category) => <Pebble id={category} category={category} size={26} />}
      />
    </div>
  )
}
