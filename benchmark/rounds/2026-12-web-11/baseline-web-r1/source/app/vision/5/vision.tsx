"use client"

import { IconBottle, IconCalendarWeek, IconPlus, IconRipple, IconStack2 } from "@tabler/icons-react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"

import { categoryName, TODAY } from "../../tide/data"
import { type EditorState, Notices, TaskDialog, TaskMenu, useEditor } from "../../tide/parts"
import {
  focusTask,
  glideFrom,
  type Placement,
  prefersStill,
  usePlacement,
} from "../../tide/placement"
import { type Tide, useTide } from "../../tide/store"
import { clock, length } from "../../tide/time"
import { Jar } from "./jar"
import { c, mark, Pebble } from "./look"
import { minuteOf, Stream, yOf } from "./stream"
import { Week } from "./week"

const SHELF = "the pile"

const VIEWS = [
  { id: "pile", name: "Pile", icon: IconStack2 },
  { id: "stream", name: "Stream", icon: IconRipple },
  { id: "jar", name: "Jar", icon: IconBottle },
  { id: "week", name: "Week", icon: IconCalendarWeek },
] as const

type ViewId = (typeof VIEWS)[number]["id"]

/** A small overshoot, then rest: how everything heavy moves here. */
const SPRING =
  "linear(0, 0.29 7%, 0.68 15%, 0.95 23%, 1.06 31%, 1.075 38%, 1.03 51%, 0.995 65%, 0.992 76%, 1)"

/** Lets the pebbles of the tray slide to their new places when one leaves or joins. */
const useShift = (order: string) => {
  const box = useRef<HTMLUListElement>(null)
  const places = useRef(new Map<string, DOMRect>())
  useLayoutEffect(() => {
    const next = new Map<string, DOMRect>()
    for (const child of box.current?.children ?? []) {
      if (!(child instanceof HTMLElement)) continue
      const id = child.dataset["item"] ?? ""
      const to = child.getBoundingClientRect()
      const from = places.current.get(id)
      next.set(id, to)
      if (from === undefined || from.width === 0 || to.width === 0 || prefersStill()) continue
      const [x, y] = [from.left - to.left, from.top - to.top]
      if (Math.abs(x) + Math.abs(y) < 1) continue
      child.animate({ translate: [`${x}px ${y}px`, "0px 0px"] }, { duration: 560, easing: SPRING })
    }
    places.current = next
  }, [order])
  return box
}

function Tray({
  tide,
  placement,
  editor,
  onStart,
}: {
  readonly tide: Tide
  readonly placement: Placement
  readonly editor: EditorState
  readonly onStart: (id: string) => void
}) {
  const box = useShift(tide.waiting.map((task) => task.id).join(" "))
  const chosen = tide.selected ?? tide.focus
  if (tide.waiting.length === 0)
    return <p className={c["empty"]}>The pile is empty. Every pebble rests in the stream.</p>
  return (
    <ul className={c["tray"]} ref={box}>
      {tide.waiting.map((task) => (
        <li
          key={task.id}
          data-item={task.id}
          data-held={placement.placing?.id === task.id ? "" : undefined}
          data-selected={chosen?.id === task.id ? "" : undefined}
          data-done={task.done ? "" : undefined}
          onPointerDown={placement.lift(task.id)}
        >
          <button
            type="button"
            className={c["trayPebble"]}
            data-focus={task.id}
            aria-pressed={chosen?.id === task.id}
            onClick={() => tide.select(task.id)}
          >
            <span className={c["trayStone"]} data-drag="" data-block={task.id}>
              <Pebble
                category={task.category}
                minutes={task.minutes}
                seed={task.id}
                done={task.done}
              />
            </span>
            <span className={c["trayName"]}>{task.title}</span>
            <span className={c["hidden"]}>
              , {categoryName(task.category)}
              {task.done ? ", done" : ""},{" "}
            </span>
            <span className={c["trayTime"]}>{length(task.minutes)}</span>
          </button>
          <TaskMenu
            tide={tide}
            task={task}
            placement={placement}
            editor={editor}
            c={c}
            shelf={SHELF}
            onStart={onStart}
          />
        </li>
      ))}
    </ul>
  )
}

/** Pebbles and jar: tasks are pebbles, the day is a stream and the timer is a jar of water. */
export function Vision() {
  const tide = useTide()
  const editor = useEditor()
  const [view, setView] = useState<{ readonly id: ViewId; readonly from: "left" | "right" | null }>(
    {
      id: "stream",
      from: null,
    },
  )
  const pile = useRef<HTMLElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const day = useRef<HTMLDivElement>(null)

  const place = (id: ViewId) => VIEWS.findIndex((option) => option.id === id)
  const show = (id: ViewId) =>
    setView((before) =>
      before.id === id ? before : { id, from: place(id) > place(before.id) ? "right" : "left" },
    )

  const placement = usePlacement({
    tide,
    policy: "nearest",
    surface: () => scroller.current,
    shelf: () => pile.current,
    scroller: () => scroller.current,
    minuteAt: (_x, y) => minuteOf(y - (day.current?.getBoundingClientRect().top ?? 0)),
    onLift: () => show("stream"),
    onLand: (id, from) => {
      glideFrom(`[data-block="${id}"]`, from, { duration: 640, easing: SPRING })
    },
  })

  const goToNow = (behavior: ScrollBehavior) =>
    scroller.current?.scrollTo({
      top: yOf(tide.minute) - 200,
      behavior: prefersStill() ? "auto" : behavior,
    })

  // The style sheet opens the stream at the present; this does it where a browser cannot.
  useEffect(() => {
    if (view.id === "stream" && scroller.current?.scrollTop === 0) goToNow("auto")
    // Only when the stream comes into view, not with every tick of the clock.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [view.id])

  const start = (id: string) => {
    show("jar")
    focusTask(id)
  }

  const panel = (id: ViewId) => ({
    "data-panel": id,
    "data-active": view.id === id ? "" : undefined,
    "data-from": view.id === id && view.from !== null ? view.from : undefined,
  })

  return (
    <div className={`${c["theme"]} ${c["page"]}`}>
      <header className={c["head"]}>
        <h1>
          {TODAY.weekday} {TODAY.day} {TODAY.month}
        </h1>
        <p className={c["headNote"]}>
          {length(tide.today.focused)} focused, {tide.today.done} of {tide.today.tasks.length} done
        </p>
        <button type="button" className={c["primary"]} onClick={editor.create}>
          <IconPlus aria-hidden="true" size={20} stroke={3} />
          New pebble
        </button>
      </header>

      <main className={c["bed"]}>
        <section
          ref={pile}
          className={c["panel"]}
          {...panel("pile")}
          data-over={placement.placing?.overShelf ? "" : undefined}
          aria-labelledby="pile-title"
        >
          <h2 id="pile-title">Pile</h2>
          <Tray tide={tide} placement={placement} editor={editor} onStart={start} />
          <p className={c["hint"]}>Drag a pebble into the stream to give it an hour.</p>
        </section>

        <section className={c["panel"]} {...panel("stream")} aria-labelledby="stream-title">
          <div className={c["panelHead"]}>
            <h2 id="stream-title">Stream</h2>
            <button type="button" className={c["small"]} onClick={() => goToNow("smooth")}>
              Go to now
            </button>
          </div>
          <Stream
            tide={tide}
            placement={placement}
            editor={editor}
            scrollRef={scroller}
            dayRef={day}
            shelf={SHELF}
            onStart={start}
          />
        </section>

        <section className={c["panel"]} {...panel("jar")} aria-labelledby="jar-title">
          <h2 id="jar-title">Jar</h2>
          <Jar tide={tide} />
        </section>

        <section className={c["panel"]} {...panel("week")} aria-labelledby="week-title">
          <h2 id="week-title">Past week</h2>
          <Week tide={tide} />
        </section>
      </main>

      <nav className={c["choices"]} aria-label="Views">
        {VIEWS.map(({ id, name, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view.id === id ? "page" : undefined}
            onClick={() => show(id)}
          >
            <Icon aria-hidden="true" size={24} stroke={2} />
            {name}
          </button>
        ))}
      </nav>

      {placement.placing?.via === "pointer" && placement.task !== undefined ? (
        <div className={c["ghost"]} ref={placement.ghostRef} aria-hidden="true">
          <Pebble
            category={placement.task.category}
            minutes={placement.task.minutes}
            seed={placement.task.id}
          />
          <span className={c["ghostTag"]}>
            {placement.placing.overShelf && placement.task.start !== null
              ? "Back to the pile"
              : placement.placing.start === null
                ? placement.task.title
                : clock(placement.placing.start)}
          </span>
        </div>
      ) : null}
      <Notices tide={tide} c={c} />
      <TaskDialog tide={tide} editor={editor} c={c} mark={mark} shelf={SHELF} />
    </div>
  )
}
