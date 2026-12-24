"use client"

import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import {
  IconBottle,
  IconCalendarWeek,
  IconGripVertical,
  IconPlus,
  IconRipple,
  IconStack2,
} from "@tabler/icons-react"
import Link from "next/link"
import { type CSSProperties, type RefObject, useLayoutEffect, useRef } from "react"

import { CATEGORY_NAMES, type Task } from "../../tide/data"
import { useTaskDrag } from "../../tide/drag"
import { flyFrom, prefersStill, taskElement } from "../../tide/motion"
import { Announcer, PlacingBar, TaskDialog, TideRoot, Toasts, useEditor } from "../../tide/parts"
import { usePlacing } from "../../tide/placing"
import { nearestFit, remaining, useTide } from "../../tide/store"
import { TaskPopover } from "../../tide/task-popover"
import { countdown, DAY_START, dayAndMonth, duration, weekday } from "../../tide/time"
import { useNarrower, useView } from "../../tide/view"
import { fonts } from "./fonts"
import { JarPanel } from "./jar"
import { Pebble, pebbleWidth, TaskPebble } from "./pebble"
import { HOUR, Stream } from "./stream"
import { WeekPanel } from "./week"

import styles from "./vision.module.css"

/** A spring that goes a little past its end and settles. */
const SPRING = "linear(0, 0.3 9%, 0.78 19%, 1.05 28%, 1.12 36%, 1.06 48%, 0.99 62%, 0.985 74%, 1)"

const FLIGHT = { duration: 720, easing: SPRING }

/** The width under which the four parts are separate views. */
const NARROW = 720

const VIEWS = [
  { id: "pile", label: "Pile", Icon: IconStack2 },
  { id: "stream", label: "Stream", Icon: IconRipple },
  { id: "jar", label: "Jar", Icon: IconBottle },
  { id: "week", label: "Week", Icon: IconCalendarWeek },
] as const

const VIEW_IDS = VIEWS.map(({ id }) => id)

const LENGTHS = [15, 30, 45, 60, 90, 120]

/** Lets the pebbles of a list spring to their new places when one joins or leaves. */
const useShift = (list: RefObject<HTMLElement | null>, order: string) => {
  const places = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const items = [...(list.current?.querySelectorAll<HTMLElement>("[data-task]") ?? [])]
    const next = new Map(items.map((item) => [item.dataset["task"] ?? "", item.offsetTop]))
    for (const item of items) {
      const before = places.current.get(item.dataset["task"] ?? "")
      const moved = before === undefined ? 0 : before - item.offsetTop
      if (moved === 0 || prefersStill()) continue
      item.animate([{ transform: `translateY(${moved}px)` }, { transform: "none" }], FLIGHT)
    }
    places.current = next
  }, [list, order])
}

/** Pebbles and jar: the day as a stream. */
export const Vision = () => (
  <TideRoot className={`${styles.root} ${fonts}`}>
    <Pebbles />
  </TideRoot>
)

const Pebbles = () => {
  const tide = useTide()
  const [view, setView] = useView(VIEW_IDS, "stream")
  const isNarrow = useNarrower(NARROW)
  const placing = usePlacing(tide)
  const editor = useEditor()
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLElement>(null)
  const pile = useRef<HTMLUListElement>(null)
  useShift(pile, tide.waiting.map(({ id }) => id).join())

  const minuteAt = (y: number) =>
    DAY_START + ((y - (track.current?.getBoundingClientRect().top ?? 0)) / HOUR) * 60

  const { drag, ghost, dragProps } = useTaskDrag({
    flight: FLIGHT,
    hold: { x: 36, y: 24 },
    scroller,
    shelf: tray,
    onBegin: () => {
      placing.cancel()
      if (isNarrow) setView("stream")
    },
    locate: (task, point, grab) => {
      const box = scroller.current?.getBoundingClientRect()
      if (box === undefined || point.x < box.left - 24 || point.x > box.right + 12) return null
      if (point.y < box.top - 24 || point.y > box.bottom + 24) return null
      return nearestFit(tide.tasks, minuteAt(point.y - Math.min(grab.y, 40)), task.minutes, task.id)
    },
    onDrop: tide.schedule,
    onShelve: tide.unschedule,
  })

  const showNow = (behavior: ScrollBehavior) =>
    scroller.current?.scrollTo({
      top: ((tide.minute - DAY_START) / 60) * HOUR - 1.6 * HOUR,
      behavior: prefersStill() ? "instant" : behavior,
    })
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (opened.current) return
    opened.current = true
    showNow("instant")
  })

  const options = {
    edit: editor.open,
    place: (task: Task) => {
      setView("stream")
      placing.begin(task)
    },
    shelveLabel: "Back to pile",
    placeLabel: "Put in stream",
    afterRemove: isNarrow ? `#${view}-tab` : "#pile-title",
  }
  const start = (task: Task) => {
    if (task.start === null) flyFrom(task.id, taskElement(task.id)?.getBoundingClientRect(), FLIGHT)
    if (isNarrow) setView("jar")
  }
  const panelProps = (id: (typeof VIEW_IDS)[number]) => ({
    inert: isNarrow && view !== id,
    "aria-labelledby": `${id}-title`,
  })

  return (
    <div className={`${styles.root} ${fonts}`}>
      <header className={styles.header}>
        <Link href="/" prefetch={false} className={styles.brand}>
          Tide
        </Link>
        <h1>
          {weekday(tide.date)} <span>{dayAndMonth(tide.date)}</span>
        </h1>
        <button type="button" className={styles.primary} onClick={() => editor.open("new")}>
          <IconPlus aria-hidden="true" size={20} stroke={2.5} />
          Add pebble
        </button>
      </header>

      <main className={styles.panels} style={{ "--view": VIEW_IDS.indexOf(view) } as CSSProperties}>
        <section
          ref={tray}
          className={styles.tray}
          data-over={drag?.overShelf === true || undefined}
          {...panelProps("pile")}
        >
          <h2 id="pile-title" tabIndex={-1}>
            The pile
          </h2>
          {tide.waiting.length === 0 ? (
            <p className={styles.empty}>Every pebble is in the stream.</p>
          ) : null}
          <ul ref={pile}>
            {tide.waiting.map((task) => (
              <li
                key={task.id}
                className={styles.loose}
                data-task={task.id}
                data-done={task.done || undefined}
                data-dragged={drag?.task.id === task.id || undefined}
                {...dragProps(task)}
              >
                <TaskPopover
                  tide={tide}
                  task={task}
                  options={options}
                  className={styles.looseButton}
                  onStart={start}
                  styles={{ ...styles, fonts }}
                >
                  <span className={styles.looseStone}>
                    <TaskPebble task={task} />
                  </span>
                  <span>
                    <span className={styles.looseTitle}>{task.title}</span>
                    <span className={styles.looseTime}>
                      {duration(task.minutes)}
                      <span className="sr-only">
                        , {CATEGORY_NAMES[task.category]}
                        {task.done ? ", done" : ""}
                      </span>
                    </span>
                  </span>
                </TaskPopover>
                <span className={styles.grip} data-grip="" aria-hidden="true">
                  <IconGripVertical size={20} />
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.streamPanel} {...panelProps("stream")}>
          <div className={styles.streamHead}>
            <h2 id="stream-title">The stream</h2>
            <button type="button" className={styles.quiet} onClick={() => showNow("smooth")}>
              Now
            </button>
          </div>
          <div ref={scroller} className={styles.scroller}>
            <Stream
              tide={tide}
              drag={drag}
              placing={placing}
              track={track}
              dragProps={dragProps}
              options={options}
              onStart={start}
              minuteAt={minuteAt}
            />
          </div>
          <PlacingBar placing={placing} styles={styles} />
        </section>

        <section className={styles.jarPanel} {...panelProps("jar")}>
          <JarPanel tide={tide} />
        </section>

        <section className={styles.weekPanel} {...panelProps("week")}>
          <WeekPanel tide={tide} />
        </section>
      </main>

      <nav className={styles.tabs} aria-label="Views">
        {VIEWS.map(({ id, label, Icon }) => (
          <button
            key={id}
            id={`${id}-tab`}
            type="button"
            aria-current={view === id ? "page" : undefined}
            onClick={() => setView(id)}
          >
            <Icon aria-hidden="true" size={22} stroke={2} />
            {id === "jar" && tide.focus !== null && tide.timerTask !== undefined ? (
              <span>
                <span className="sr-only">{label} </span>
                {countdown(remaining(tide.timerTask))}
              </span>
            ) : (
              label
            )}
          </button>
        ))}
      </nav>

      {drag === null ? null : (
        <div ref={ghost} className={styles.ghost} aria-hidden="true">
          <TaskPebble task={drag.task} />
          <span>{drag.task.title}</span>
        </div>
      )}

      <TaskDialog
        editor={editor}
        styles={{ ...styles, dialog: `${styles.dialog} ${fonts}` }}
        addLabel="Add pebble"
        placeholder="Something to do"
        onSave={(editing, draft) => {
          if (editing === "new") {
            tide.add(draft)
            if (isNarrow) setView("pile")
          } else tide.edit(editing, draft)
        }}
        renderMinutes={(minutes, setMinutes) => (
          <RadioGroup
            className={styles.field}
            aria-label="Size"
            value={minutes}
            onValueChange={(next) => setMinutes(next)}
          >
            <span className={styles.label}>Size</span>
            <div className={styles.sizes}>
              {[...new Set([...LENGTHS, minutes])]
                .toSorted((a, b) => a - b)
                .map((length) => (
                  <label key={length} className={styles.size}>
                    <Radio.Root value={length} className={styles.radio}>
                      <Radio.Indicator />
                    </Radio.Root>
                    <Pebble
                      name={String(length)}
                      category="deep"
                      width={pebbleWidth(length) * 0.62}
                      height={pebbleWidth(length) * 0.47}
                      hasIcon={false}
                    />
                    {duration(length)}
                  </label>
                ))}
            </div>
          </RadioGroup>
        )}
        renderCategory={(category) => (
          <>
            <Pebble name={category} category={category} width={34} height={28} />
            {CATEGORY_NAMES[category]}
          </>
        )}
      />
      <Toasts styles={{ ...styles, toasts: `${styles.toasts} ${fonts}` }} />
      <Announcer tide={tide} />
    </div>
  )
}
