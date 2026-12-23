"use client"

import { Button } from "@base-ui/react/button"
import { Popover } from "@base-ui/react/popover"
import {
  IconArrowsVertical,
  IconBasket,
  IconBottle,
  IconCheck,
  IconPencil,
  IconPlayerPlayFilled,
  IconPlus,
  IconRipple,
  IconSailboat,
  IconStack2,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react"

import { FastClock } from "../../tide/fast-clock"
import {
  categoryName,
  clockText,
  DAY_END,
  DAY_START,
  dayTotals,
  HOURS,
  isScheduled,
  lengthText,
  remainingSeconds,
  scheduledTasks,
  spanText,
  type Task,
  timerText,
  waitingTasks,
} from "../../tide/model"
import { Notices } from "../../tide/notices"
import { Placement } from "../../tide/placement"
import { type Editing, TaskDialog } from "../../tide/task-dialog"
import { prefersReducedMotion, useTaskDrag } from "../../tide/use-task-drag"
import { useTide } from "../../tide/use-tide"
import { useToday } from "../../tide/use-today"
import { Jar } from "./jar"
import { Pebble, sizeOf } from "./pebble"
import { coursePath, layPebbles, LENGTH, minutesAt, STREAM_WIDTH, WATER, xOf, yOf } from "./stream"
import { WeekStacks } from "./week-stacks"

import styles from "./pebbles.module.css"

const SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)"

const VIEWS = [
  { id: "pile", name: "Pile", Icon: IconBasket },
  { id: "stream", name: "Stream", Icon: IconRipple },
  { id: "jar", name: "Jar", Icon: IconBottle },
  { id: "week", name: "Week", Icon: IconStack2 },
] as const

type View = (typeof VIEWS)[number]["id"]

/** The pointer holds a pebble by its middle. */
const hold = (task: Task) => ({ x: sizeOf(task.minutes) / 2, y: sizeOf(task.minutes) / 2 })

/** Lets the pebbles left in the tray roll to their new places when one leaves or joins them. */
const useRolling = (order: string) => {
  const list = useRef<HTMLUListElement>(null)
  const places = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const seen = new Map<string, number>()
    for (const item of list.current?.querySelectorAll<HTMLElement>("[data-roll]") ?? []) {
      const id = item.dataset["roll"] ?? ""
      seen.set(id, item.offsetTop)
      const before = places.current.get(id)
      if (before === undefined || before === item.offsetTop || prefersReducedMotion()) continue
      item.animate(
        { translate: [`0 ${before - item.offsetTop}px`, "0 0"] },
        { duration: 480, easing: SPRING },
      )
    }
    places.current = seen
  }, [order])
  return list
}

/** Vision 5: pebbles in a stream, and a jar that fills while you focus. */
export const Pebbles = ({ builtOn }: { readonly builtOn: string }) => {
  const tide = useTide()
  const { today, lastWeekSpan } = useToday(builtOn)
  const [view, setView] = useState<View>("stream")
  const [editing, setEditing] = useState<Editing | null>(null)
  const [menuFor, setMenuFor] = useState<number | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLElement>(null)

  const { drag, previewRef, begin } = useTaskDrag({
    tide,
    hold,
    scrollers: [scroller],
    settle: { duration: 560, easing: SPRING },
    onStart: () => {
      setMenuFor(null)
      setView("stream")
    },
    locate: ({ x, y, task }) => {
      const stream = scroller.current?.getBoundingClientRect()
      const course = track.current?.getBoundingClientRect()
      if (stream && course && x > stream.left && x < stream.right && y > stream.top - 12)
        return y > stream.bottom + 12 ? null : minutesAt(y - course.top) - task.minutes / 2
      const pile = tray.current?.getBoundingClientRect()
      const over = pile && x > pile.left && x < pile.right && y > pile.top && y < pile.bottom
      return over ? "waiting" : null
    },
  })

  const jump = (behavior: ScrollBehavior) => {
    const element = scroller.current
    if (element !== null)
      element.scrollTo({ top: yOf(tide.now) - element.clientHeight * 0.36, behavior })
  }
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    jump("instant")
  })

  const waiting = waitingTasks(tide.tasks)
  const pile = useRolling(waiting.map((task) => task.id).join(" "))
  const laid = layPebbles(scheduledTasks(tide.tasks))
  const totals = dayTotals(tide.tasks)
  const { placing, placingTask, timed } = tide
  const target = drag?.target?.kind === "slot" ? drag.target : null
  const ghost =
    target !== null && drag !== null
      ? { start: target.start, task: drag.task, blocked: target.blocker !== undefined }
      : placing !== null && placingTask !== undefined
        ? { start: placing.start, task: placingTask, blocked: false }
        : null

  const open = (task: Task) => {
    tide.select(task.id)
    setMenuFor(menuFor === task.id ? null : task.id)
  }
  const place = (task: Task) => {
    setMenuFor(null)
    setView("stream")
    tide.placeBegin(task.id)
  }
  // The task whose actions are open stays in the bubble while it closes.
  const [shown, setShown] = useState<number | null>(null)
  if (menuFor !== null && menuFor !== shown) setShown(menuFor)
  const menuTask = tide.tasks.find((task) => task.id === shown)
  const act = (action: () => void) => () => {
    setMenuFor(null)
    action()
  }

  return (
    <div
      className={`${styles.theme} ${styles.page}`}
      style={{ "--tick": tide.fast ? "250ms" : "1s" } as CSSProperties}
    >
      <header className={styles.header}>
        <h1 className={styles.date}>
          {today.weekday} {today.day} {today.month}
        </h1>
        <p className={styles.totals}>
          {lengthText(Math.floor(totals.focused))} focused of {lengthText(totals.planned)},{" "}
          {totals.done} of {totals.count} done
        </p>
        <div className={styles.controls}>
          <Link href="/" prefetch={false} className={styles.home}>
            Tide
          </Link>
          <FastClock tide={tide} styles={styles} />
          <Button className={styles.button} onClick={() => setEditing({ mode: "add" })}>
            <IconPlus size={20} aria-hidden="true" />
            <span>
              New<span className={styles.wide}> task</span>
            </span>
          </Button>
        </div>
      </header>

      <main className={styles.views} data-view={view}>
        <section
          ref={tray}
          className={styles.panel}
          data-panel="pile"
          aria-labelledby="pebbles-pile"
          data-target={drag?.target?.kind === "waiting" || undefined}
        >
          <h2 className={styles.title} id="pebbles-pile">
            Pile
          </h2>
          {waiting.length === 0 ? (
            <p className={styles.note}>The pile is empty. Every pebble is in the stream.</p>
          ) : (
            <ul ref={pile} className={styles.pile}>
              {waiting.map((task) => (
                <li
                  key={task.id}
                  data-roll={task.id}
                  data-lifted={drag?.task.id === task.id || undefined}
                >
                  <button
                    type="button"
                    className={styles.piled}
                    aria-pressed={menuFor === task.id}
                    onPointerDown={(event) => begin(event, task)}
                    onClick={() => open(task)}
                  >
                    <Pebble
                      category={task.category}
                      size={sizeOf(task.minutes)}
                      seed={task.id}
                      block={task.id}
                    >
                      {task.done ? <IconCheck size={24} stroke={3} /> : undefined}
                    </Pebble>
                    <span className={styles.piledText}>
                      <strong>{task.title}</strong>
                      <span>{lengthText(task.minutes)}</span>
                      <span className="visually-hidden">
                        {categoryName(task.category)}
                        {task.done ? ", done" : ""}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={styles.panel} data-panel="stream" aria-labelledby="pebbles-stream">
          <div className={styles.panelHead}>
            <h2 className={styles.title} id="pebbles-stream">
              Stream
            </h2>
            <Button
              className={styles.button}
              onClick={() => jump(prefersReducedMotion() ? "instant" : "smooth")}
            >
              <IconSailboat size={20} aria-hidden="true" />
              Now
            </Button>
          </div>
          <section
            ref={scroller}
            className={styles.scroller}
            aria-label="Hours of the stream"
            // It scrolls, so the keyboard has to reach it.
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
          >
            <div ref={track} className={styles.track} style={{ height: LENGTH }}>
              <svg
                className={styles.stream}
                width={STREAM_WIDTH}
                height={LENGTH}
                viewBox={`0 0 ${STREAM_WIDTH} ${LENGTH}`}
                aria-hidden="true"
              >
                <path
                  className={styles.bank}
                  d={coursePath(DAY_START, DAY_END)}
                  strokeWidth={WATER + 6}
                />
                <path
                  className={styles.water}
                  d={coursePath(DAY_START, DAY_END)}
                  strokeWidth={WATER}
                />
                {tide.sessions
                  .filter((session) => session.end - session.start > 30)
                  .map((session) => (
                    <path
                      key={`${session.taskId}-${session.start}`}
                      className={styles.focused}
                      d={coursePath(session.start / 60, session.end / 60)}
                      strokeWidth={WATER}
                    />
                  ))}
                <path
                  className={styles.ripple}
                  d={coursePath(DAY_START, DAY_END)}
                  transform="translate(-26 0)"
                />
                <path
                  className={styles.ripple}
                  d={coursePath(DAY_START, DAY_END)}
                  transform="translate(22 0)"
                />
              </svg>
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  className={styles.hour}
                  style={{ top: yOf(hour * 60), left: xOf(hour * 60) - WATER / 2 - 38 }}
                  aria-hidden="true"
                >
                  {hour}
                </span>
              ))}
              <div
                className={styles.now}
                style={{ transform: `translateY(${yOf(tide.now)}px)` }}
                aria-hidden="true"
              >
                <span style={{ left: xOf(tide.now) - WATER / 2 - 56 }}>{clockText(tide.now)}</span>
              </div>
              <ol className={styles.laid}>
                {laid.map(({ task, size, x, y }) => (
                  <li
                    key={task.id}
                    style={{ top: y, "--x": `${x}px`, "--size": `${size}px` } as CSSProperties}
                    data-lifted={
                      drag?.task.id === task.id || placing?.taskId === task.id || undefined
                    }
                    data-running={(tide.running && timed?.id === task.id) || undefined}
                    data-short={task.minutes < 30 || undefined}
                  >
                    <button
                      type="button"
                      className={styles.laidButton}
                      aria-pressed={menuFor === task.id}
                      onPointerDown={(event) => begin(event, task)}
                      onClick={() => open(task)}
                    >
                      <Pebble category={task.category} size={size} seed={task.id} block={task.id}>
                        {task.done ? (
                          <IconCheck size={Math.round(size * 0.42)} stroke={3} />
                        ) : undefined}
                      </Pebble>
                      <span className={styles.laidText}>
                        <strong>{task.title}</strong>
                        <span>{spanText(task.start, task.minutes)}</span>
                        <span className="visually-hidden">
                          {categoryName(task.category)}
                          {task.done ? ", done" : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              {ghost === null ? null : (
                <div
                  className={styles.ghost}
                  data-slot-preview=""
                  data-blocked={ghost.blocked || undefined}
                  style={
                    {
                      top: yOf(ghost.start + ghost.task.minutes / 2),
                      "--x": `${xOf(ghost.start + ghost.task.minutes / 2)}px`,
                      "--size": `${sizeOf(ghost.task.minutes)}px`,
                    } as CSSProperties
                  }
                  aria-hidden="true"
                >
                  <i />
                  <span>
                    {ghost.blocked ? "No room here" : spanText(ghost.start, ghost.task.minutes)}
                  </span>
                </div>
              )}
            </div>
          </section>
          <Placement tide={tide} styles={styles} />
        </section>

        <section className={styles.panel} data-panel="jar" aria-labelledby="pebbles-jar">
          <h2 className={styles.title} id="pebbles-jar">
            Jar
          </h2>
          <Jar tide={tide} />
        </section>

        <section className={styles.panel} data-panel="week" aria-labelledby="pebbles-week">
          <h2 className={styles.title} id="pebbles-week">
            Last week
          </h2>
          <WeekStacks span={lastWeekSpan} />
        </section>
      </main>

      <nav className={styles.bar} aria-label="Views">
        {VIEWS.map(({ id, name, Icon }) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>
            <Icon size={22} aria-hidden="true" />
            {id === "jar" && timed !== undefined ? (
              <span>
                <span className="visually-hidden">Jar, </span>
                {timerText(remainingSeconds(timed))}
              </span>
            ) : (
              <span>{name}</span>
            )}
          </button>
        ))}
      </nav>

      <Popover.Root
        open={menuFor !== null}
        onOpenChange={(next, details) => {
          if (next) return
          // A press of the pebble itself is left to its own button, which closes the bubble.
          const pressed = details.event.target
          const own =
            details.reason === "outside-press" &&
            pressed instanceof Element &&
            pressed.closest("button")?.querySelector(`[data-task-block="${menuFor}"]`)
          if (!own) setMenuFor(null)
        }}
      >
        <Popover.Portal>
          <Popover.Positioner
            className={styles.bubblePlace}
            anchor={() => document.querySelector(`[data-task-block="${shown}"]`)}
            side="bottom"
            align="start"
            sideOffset={10}
            collisionPadding={12}
          >
            <Popover.Popup className={`${styles.theme} ${styles.bubble}`}>
              {menuTask === undefined ? null : (
                <>
                  <Popover.Title className={styles.bubbleTitle}>{menuTask.title}</Popover.Title>
                  <Popover.Description className={styles.bubbleNote}>
                    {categoryName(menuTask.category)}, {lengthText(menuTask.minutes)}
                  </Popover.Description>
                  <div className={styles.bubbleActions}>
                    {menuTask.done || tide.timer?.taskId === menuTask.id ? null : (
                      <Button
                        className={styles.button}
                        onClick={act(() => {
                          tide.start(menuTask.id)
                          setView("jar")
                        })}
                      >
                        <IconPlayerPlayFilled size={18} aria-hidden="true" />
                        Focus
                      </Button>
                    )}
                    <Button
                      className={styles.button}
                      onClick={act(() => tide.toggleDone(menuTask.id))}
                    >
                      <IconCheck size={18} aria-hidden="true" />
                      {menuTask.done ? "Reopen" : "Done"}
                    </Button>
                    <Button className={styles.button} onClick={() => place(menuTask)}>
                      <IconArrowsVertical size={18} aria-hidden="true" />
                      {isScheduled(menuTask) ? "Move" : "Place"}
                    </Button>
                    {isScheduled(menuTask) ? (
                      <Button
                        className={styles.button}
                        onClick={act(() => tide.unschedule(menuTask.id))}
                      >
                        <IconBasket size={18} aria-hidden="true" />
                        To pile
                      </Button>
                    ) : null}
                    <Button
                      className={styles.button}
                      onClick={act(() => setEditing({ mode: "edit", id: menuTask.id }))}
                    >
                      <IconPencil size={18} aria-hidden="true" />
                      Edit
                    </Button>
                    <Button className={styles.button} onClick={act(() => tide.remove(menuTask.id))}>
                      <IconTrash size={18} aria-hidden="true" />
                      Remove
                    </Button>
                  </div>
                </>
              )}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>

      {drag === null ? null : (
        <div ref={previewRef} className={styles.preview} aria-hidden="true">
          <Pebble
            category={drag.task.category}
            size={sizeOf(drag.task.minutes)}
            seed={drag.task.id}
          />
          {target === null ? <span>{drag.task.title}</span> : null}
        </div>
      )}

      <Notices tide={tide} styles={styles} />
      <TaskDialog
        tide={tide}
        editing={editing}
        onClose={() => setEditing(null)}
        styles={styles}
        theme={styles["theme"] ?? ""}
        waitingLabel="On the pile"
        marker={(category) => <Pebble category={category} size={30} seed={category.length} />}
      />
    </div>
  )
}
