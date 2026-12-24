"use client"

import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { IconArrowsMove, IconCheck, IconGripVertical, IconPlus } from "@tabler/icons-react"
import Link from "next/link"
import { useRef, useState } from "react"

import { taskActions } from "../../tide/actions"
import { CATEGORY_NAMES, type CategoryId, type Task } from "../../tide/data"
import { useTaskDrag } from "../../tide/drag"
import { CATEGORY_ICONS } from "../../tide/icons"
import { focusTaskSoon } from "../../tide/motion"
import { Announcer, TaskDialog, TideRoot, Toasts, useEditor } from "../../tide/parts"
import { usePlacing } from "../../tide/placing"
import { conflict, type Tide, useTide } from "../../tide/store"
import {
  clamp,
  clock,
  DAY_END,
  DAY_START,
  dayAndMonth,
  duration,
  snap,
  span,
  weekday,
} from "../../tide/time"
import { useView } from "../../tide/view"
import { fonts } from "./fonts"
import { minuteOfAngle, SIZE } from "./geometry"
import { Ring } from "./ring"
import { Week } from "./week"

import styles from "./vision.module.css"

const FLIGHT = { duration: 600, easing: "cubic-bezier(0.45, 0, 0.2, 1)" }

const LENGTHS = [15, 30, 45, 60, 75, 90, 120, 150]

/** The glowing round icon that marks a category. */
export const Glow = ({ category }: { readonly category: CategoryId }) => {
  const Icon = CATEGORY_ICONS[category]
  return (
    <span className={styles.glow} data-category={category} aria-hidden="true">
      <Icon size={18} stroke={1.75} />
    </span>
  )
}

/** Nocturne: the day as a clock face seen at night. */
export const Vision = () => (
  <TideRoot className={`${styles.root} ${fonts}`}>
    <Nocturne />
  </TideRoot>
)

const Nocturne = () => {
  const tide = useTide()
  const [view, setView] = useView(["day", "week"], "day")
  const [list, setList] = useState<"waiting" | "agenda">("waiting")
  const placing = usePlacing(tide, {
    allowTaken: true,
    orientation: "horizontal",
    // Where the two lists share a place, the view goes with the task that changes list.
    onPlace: () => setList("agenda"),
  })
  const editor = useEditor()
  const ring = useRef<HTMLDivElement>(null)
  const waiting = useRef<HTMLElement>(null)

  /** The minute of the day the pointer is at, as the ring stands now. */
  const minuteAt = ({ x, y }: { x: number; y: number }) => {
    const box = ring.current?.getBoundingClientRect()
    if (box === undefined) return DAY_START
    const angle =
      (Math.atan2(y - (box.top + box.height / 2), x - (box.left + box.width / 2)) * 180) / Math.PI
    return minuteOfAngle(angle + 90 - Number(ring.current?.dataset["turn"] ?? 0))
  }
  const { drag, ghost, dragProps } = useTaskDrag({
    flight: FLIGHT,
    hold: { x: 24, y: 24 },
    shelf: waiting,
    onBegin: placing.cancel,
    locate: (task, point) => {
      const box = ring.current?.getBoundingClientRect()
      if (box === undefined) return null
      const distance =
        (Math.hypot(point.x - box.left - box.width / 2, point.y - box.top - box.height / 2) /
          box.width) *
        SIZE
      if (distance < 130 || distance > 340) return null
      return clamp(snap(minuteAt(point) - task.minutes / 2), DAY_START, DAY_END - task.minutes)
    },
    onDrop: (task, start) => {
      const blocker = conflict(tide.tasks, start, task.minutes, task.id)
      if (blocker === undefined) {
        tide.schedule(task, start)
        setList("agenda")
      } else {
        tide.notify(
          `${task.title} cannot start at ${clock(start)}, it would overlap ${blocker.title}`,
        )
      }
    },
    onShelve: tide.unschedule,
  })

  const rowProps = (task: Task) => ({
    "data-task": task.id,
    "data-dragged": drag?.task.id === task.id || undefined,
    "data-done": task.done || undefined,
    "data-selected": tide.selected?.id === task.id || undefined,
    className: styles.row,
    ...dragProps(task),
  })
  const grip = (
    <span className={styles.grip} data-grip="" aria-hidden="true">
      <IconGripVertical size={18} />
    </span>
  )

  return (
    <div className={`${styles.root} ${fonts}`} data-view={view}>
      <header className={styles.header}>
        <div className={styles.date}>
          <h1>{weekday(tide.date)}</h1>
          <p>{dayAndMonth(tide.date)}</p>
        </div>
        <nav className={styles.views} aria-label="Views">
          <Link href="/" prefetch={false} className={styles.brand}>
            Tide
          </Link>
          <button
            type="button"
            aria-current={view === "day" ? "page" : undefined}
            onClick={() => setView("day")}
          >
            Today
          </button>
          <button
            type="button"
            aria-current={view === "week" ? "page" : undefined}
            onClick={() => setView("week")}
          >
            Week
          </button>
        </nav>
        <button type="button" className={styles.add} onClick={() => editor.open("new")}>
          <IconPlus aria-hidden="true" size={18} />
          Add task
        </button>
      </header>

      {view === "week" ? (
        <Week tide={tide} />
      ) : (
        <main className={styles.day} data-list={list}>
          <section className={styles.dial} aria-label="The day as a ring">
            <Ring
              tide={tide}
              drag={drag}
              placing={placing}
              boxRef={ring}
              dragProps={dragProps}
              minuteAt={minuteAt}
            />
          </section>

          <Details tide={tide} edit={editor.open} place={placing.begin} />

          <div className={styles.lists}>
            <button
              type="button"
              aria-pressed={list === "waiting"}
              onClick={() => setList("waiting")}
            >
              Waiting <span>{tide.waiting.length}</span>
            </button>
            <button
              type="button"
              aria-pressed={list === "agenda"}
              onClick={() => setList("agenda")}
            >
              Agenda <span>{tide.scheduled.length}</span>
            </button>
          </div>

          <section
            ref={waiting}
            className={styles.waiting}
            data-over={drag?.overShelf === true || undefined}
            aria-labelledby="waiting-title"
          >
            <h2 id="waiting-title" tabIndex={-1}>
              Waiting
            </h2>
            {tide.waiting.length === 0 ? (
              <p className={styles.empty}>Every task has its hour on the ring.</p>
            ) : (
              <ul>
                {tide.waiting.map((task) => (
                  <li key={task.id} {...rowProps(task)}>
                    {grip}
                    <button
                      type="button"
                      className={styles.rowMain}
                      aria-pressed={tide.selected?.id === task.id}
                      onClick={() => tide.select(task.id)}
                    >
                      <Glow category={task.category} />
                      <span>
                        <span className={styles.rowTitle}>{task.title}</span>
                        <span className={styles.rowMeta}>
                          {duration(task.minutes)}, {CATEGORY_NAMES[task.category]}
                          {task.done ? ", done" : ""}
                        </span>
                      </span>
                    </button>
                    {task.done ? null : (
                      <button
                        type="button"
                        className={styles.round}
                        data-nodrag=""
                        aria-label={`Place ${task.title} on the ring`}
                        title="Place on the ring"
                        onClick={() => placing.begin(task)}
                      >
                        <IconArrowsMove aria-hidden="true" size={18} stroke={1.75} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.agenda} aria-labelledby="agenda-title">
            <h2 id="agenda-title">Agenda</h2>
            {tide.scheduled.length === 0 ? (
              <p className={styles.empty}>Bring a task to an hour on the ring.</p>
            ) : (
              <ol>
                {tide.scheduled.map((task, index) => (
                  <li key={task.id} {...rowProps(task)}>
                    {grip}
                    <button
                      type="button"
                      className={styles.rowMain}
                      aria-pressed={tide.selected?.id === task.id}
                      onClick={() => tide.select(task.id)}
                    >
                      <span
                        className={styles.number}
                        data-category={task.category}
                        aria-hidden="true"
                      >
                        {index + 1}
                      </span>
                      <span className={styles.rowTitle}>{task.title}</span>
                      {task.done ? <IconCheck aria-label="Done" size={18} stroke={1.75} /> : null}
                      <span className={styles.rowTime}>{clock(task.start ?? 0)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </main>
      )}

      {drag === null ? null : (
        <div ref={ghost} className={styles.ghost} aria-hidden="true">
          <Glow category={drag.task.category} />
          {drag.task.title}
        </div>
      )}

      <TaskDialog
        editor={editor}
        styles={{ ...styles, dialog: `${styles.dialog} ${fonts}` }}
        addLabel="Add task"
        placeholder="What needs doing"
        onSave={(editing, draft) => {
          if (editing === "new") {
            const task = tide.add(draft)
            setList("waiting")
            if (view === "day") focusTaskSoon(task.id)
          } else tide.edit(editing, draft)
        }}
        renderMinutes={(minutes, setMinutes) => (
          <RadioGroup
            className={styles.field}
            aria-label="Length"
            value={minutes}
            onValueChange={(next) => setMinutes(next)}
          >
            <span className={styles.label}>Length</span>
            <div className={styles.lengths}>
              {[...new Set([...LENGTHS, minutes])]
                .toSorted((a, b) => a - b)
                .map((length) => (
                  <label key={length} className={styles.length}>
                    <Radio.Root value={length} className={styles.radio}>
                      <Radio.Indicator />
                    </Radio.Root>
                    {duration(length)}
                  </label>
                ))}
            </div>
          </RadioGroup>
        )}
        renderCategory={(category) => (
          <>
            <Glow category={category} />
            {CATEGORY_NAMES[category]}
          </>
        )}
      />
      <Toasts styles={{ ...styles, toasts: `${styles.toasts} ${fonts}` }} />
      <Announcer tide={tide} />
    </div>
  )
}

const Details = ({
  tide,
  edit,
  place,
}: {
  readonly tide: Tide
  readonly edit: (task: Task) => void
  readonly place: (task: Task) => void
}) => {
  const { selected, timerTask } = tide
  if (selected === undefined)
    return <section className={styles.details} aria-label="Selected task" />
  const canFocus =
    selected.id !== timerTask?.id && !selected.done && selected.focused < selected.minutes * 60
  return (
    <section className={styles.details} aria-labelledby="details-title">
      <div className={styles.detailsHead}>
        <Glow category={selected.category} />
        <div>
          <h2 id="details-title" tabIndex={-1}>
            {selected.title}
          </h2>
          <p>
            {selected.start === null
              ? `${duration(selected.minutes)}, waiting`
              : span(selected.start, selected.minutes)}
            , {duration(selected.focused / 60)} focused
          </p>
        </div>
      </div>
      <div className={styles.actions}>
        {canFocus ? (
          <button type="button" className={styles.quiet} onClick={() => tide.start(selected)}>
            Focus on this
          </button>
        ) : null}
        {taskActions(tide, selected, {
          edit,
          place,
          shelveLabel: "Take off",
          placeLabel: "Place",
          afterRemove: "#details-title",
        }).map(({ key, label, Icon, run }) => (
          <button key={key} type="button" data-action={key} className={styles.quiet} onClick={run}>
            <Icon aria-hidden="true" size={18} stroke={1.75} />
            {label}
          </button>
        ))}
      </div>
    </section>
  )
}
