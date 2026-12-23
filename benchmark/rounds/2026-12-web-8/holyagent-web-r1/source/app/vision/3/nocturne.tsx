"use client"

import { Switch } from "@base-ui/react/switch"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconArrowBackUp,
  IconCheck,
  IconCirclePlus,
  IconClockPlus,
  IconGripVertical,
  IconPencil,
  IconPlus,
  IconRotate,
  IconRotateClockwise2,
  IconTrash,
} from "@tabler/icons-react"
import { type ReactNode, type RefObject, useRef, useState } from "react"

import { CategoryIcon } from "../../../tide/category-icon"
import { changeView } from "../../../tide/change-view"
import { type CategoryId, categoryName, TODAY } from "../../../tide/data"
import { Notices } from "../../../tide/notices"
import { type Planner, usePlanner } from "../../../tide/planner"
import { TaskEditor } from "../../../tide/task-editor"
import { clock, countdown, duration, span } from "../../../tide/time"
import { Tip } from "../../../tide/tip"
import { useTaskDrag } from "../../../tide/use-task-drag"
import { Dial, minuteAt } from "./dial"
import { WeekRings } from "./week-rings"

import styles from "./nocturne.module.css"

type Drag = ReturnType<typeof useTaskDrag>

const Badge = ({ category }: { readonly category: CategoryId }) => (
  <span className={styles.badge} data-category={category}>
    <CategoryIcon category={category} size={16} />
  </span>
)

/** Vision 3: the day as a clock face at night, with every task an arc of its ring. */
export function Nocturne() {
  const planner = usePlanner()
  const [view, setView] = useState("day")
  const face = useRef<HTMLDivElement>(null)
  const waiting = useRef<HTMLElement>(null)

  const drag = useTaskDrag({
    planner,
    home: waiting,
    locate: (x, y) => {
      const rect = face.current?.getBoundingClientRect()
      if (rect === undefined || rect.width === 0) return null
      const [dx, dy] = [x - rect.left - rect.width / 2, y - rect.top - rect.height / 2]
      const away = Math.hypot(dx, dy) / (rect.width / 2)
      if (away < 0.45 || away > 1.12) return null
      const turn = Number(face.current?.dataset["turn"] ?? 0)
      return minuteAt((Math.atan2(dx, -dy) * 180) / Math.PI - turn)
    },
  })

  return (
    <Tabs.Root
      className={styles.page}
      data-vision="3"
      value={view}
      onValueChange={(next) => changeView(() => setView(String(next)))}
    >
      <header className={styles.header}>
        <h1>
          {TODAY.weekday} {TODAY.day} {TODAY.month}
        </h1>
        {planner.timerTask === undefined ? null : (
          <p className={styles.headerTimer}>
            {countdown(planner.timerTask.minutes - planner.timerTask.focused)}
          </p>
        )}
        <label className={styles.fast} htmlFor="fast-clock">
          Fast clock 60×
          <Switch.Root
            id="fast-clock"
            className={styles.switch}
            checked={planner.fast}
            onCheckedChange={planner.setFast}
          >
            <Switch.Thumb className={styles.thumb} />
          </Switch.Root>
        </label>
        <Tabs.List className={styles.views} aria-label="View">
          <Tabs.Tab value="day" className={styles.view}>
            Today
          </Tabs.Tab>
          <Tabs.Tab value="week" className={styles.view}>
            Week
          </Tabs.Tab>
          <Tabs.Indicator className={styles.viewMark} />
        </Tabs.List>
      </header>

      <Tabs.Panel value="day" className={styles.day} render={<main />}>
        <Waiting planner={planner} drag={drag} home={waiting} />
        <section className={styles.center} aria-labelledby="dial-title">
          <h2 id="dial-title" className="unseen" tabIndex={-1} data-fallback="">
            The day as a ring
          </h2>
          <Dial planner={planner} drag={drag} faceRef={face} />
          <Controls planner={planner} />
        </section>
        <Agenda planner={planner} />
        <Details planner={planner} />
      </Tabs.Panel>
      <Tabs.Panel value="week" className={styles.weekPanel} render={<main />}>
        <WeekRings />
      </Tabs.Panel>

      {drag.task === undefined ? null : (
        <div
          className={styles.ghost}
          ref={drag.ghost}
          data-category={drag.task.category}
          aria-hidden="true"
        >
          <CategoryIcon category={drag.task.category} />
          {drag.task.title}
          <span>{drag.overHome ? "off the ring" : duration(drag.task.minutes)}</span>
        </div>
      )}
      <TaskEditor planner={planner} styles={styles} mark={(id) => <Badge category={id} />} />
      <Notices planner={planner} styles={styles} />
    </Tabs.Root>
  )
}

/** The one or two buttons under the readout: what can be done with the timer now. */
function Controls({ planner }: { readonly planner: Planner }) {
  const { preview, conflict, focus: task, timer } = planner
  if (preview?.via === "keys")
    return (
      <fieldset className={styles.controls} aria-label="Place the task">
        <button
          type="button"
          className={styles.round}
          aria-label="Earlier"
          onClick={() => planner.nudge(-15)}
        >
          <IconRotate size={20} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles.primary}
          disabled={conflict !== undefined}
          onClick={planner.confirm}
        >
          Set here
        </button>
        <button
          type="button"
          className={styles.round}
          aria-label="Later"
          onClick={() => planner.nudge(15)}
        >
          <IconRotateClockwise2 size={20} aria-hidden="true" />
        </button>
        <button type="button" className={styles.under} onClick={planner.cancel}>
          Cancel
        </button>
      </fieldset>
    )
  if (task === undefined) return <div className={styles.controls} />
  if (timer?.status === "finished")
    return (
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.primary}
          onClick={() => planner.toggleDone(task.id)}
        >
          Mark done
        </button>
        <button type="button" className={styles.quiet} onClick={() => planner.extend(task.id)}>
          Add 15 min
        </button>
      </div>
    )
  return (
    <div className={styles.controls}>
      {timer?.status === "running" ? (
        <button type="button" className={styles.primary} onClick={planner.pause}>
          Pause
        </button>
      ) : (
        <button
          type="button"
          className={styles.primary}
          disabled={task.done}
          onClick={() => planner.start(task.id)}
        >
          {timer?.status === "paused" ? "Resume" : "Start focus"}
        </button>
      )}
      {timer === null ? null : (
        <button type="button" className={styles.quiet} onClick={planner.stop}>
          Stop
        </button>
      )}
    </div>
  )
}

function Waiting({
  planner,
  drag,
  home,
}: {
  readonly planner: Planner
  readonly drag: Drag
  readonly home: RefObject<HTMLElement | null>
}) {
  return (
    <section
      ref={home}
      className={styles.waiting}
      aria-labelledby="waiting-title"
      data-target={drag.overHome ? "" : undefined}
    >
      <div className={styles.listHead}>
        <h2 id="waiting-title">Unscheduled</h2>
        <button type="button" className={styles.add} onClick={planner.add}>
          <IconPlus size={18} aria-hidden="true" />
          Add task
        </button>
      </div>
      {planner.waiting.length === 0 ? (
        <p className={styles.empty}>Every task is on the ring.</p>
      ) : (
        <ul className={styles.list}>
          {planner.waiting.map((task) => (
            <li
              key={task.id}
              className={styles.item}
              data-held={drag.task?.id === task.id ? "" : undefined}
              data-selected={planner.selectedId === task.id ? "" : undefined}
              onPointerDown={(event) => drag.grab(event, task)}
            >
              <span
                className={styles.grip}
                data-grip=""
                onPointerDown={(event) => {
                  event.stopPropagation()
                  drag.grab(event, task)
                }}
              >
                <IconGripVertical size={16} aria-hidden="true" />
              </span>
              <button
                type="button"
                className={styles.itemName}
                data-task={task.id}
                data-done={task.done ? "" : undefined}
                aria-pressed={planner.selectedId === task.id}
                onClick={() => planner.select(task.id)}
              >
                <Badge category={task.category} />
                <span>
                  <span className={styles.itemTitle}>{task.title}</span>
                  <span className={styles.itemMeta}>
                    {categoryName(task.category)}, {duration(task.minutes)}
                  </span>
                </span>
              </button>
              <Tip
                label={`Schedule ${task.title}`}
                className={styles.iconButton}
                popup={styles.tip}
                onClick={() => planner.beginPlacing(task.id)}
              >
                <IconClockPlus size={18} aria-hidden="true" />
              </Tip>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Agenda({ planner }: { readonly planner: Planner }) {
  return (
    <section className={styles.agenda} aria-labelledby="agenda-title">
      <div className={styles.listHead}>
        <h2 id="agenda-title">Agenda</h2>
        <p>
          {duration(planner.totals.focused)} of {duration(planner.totals.planned)}
          <span className="unseen"> focused</span>
        </p>
      </div>
      <ol className={styles.list}>
        {planner.scheduled.map((task) => (
          <li key={task.id}>
            <button
              type="button"
              className={styles.entry}
              data-done={task.done ? "" : undefined}
              data-active={planner.timerTask?.id === task.id ? "" : undefined}
              aria-pressed={planner.selectedId === task.id}
              onClick={() => planner.select(task.id)}
            >
              <span className={styles.time}>{clock(task.start)}</span>
              <Badge category={task.category} />
              <span className={styles.entryTitle}>{task.title}</span>
              {task.done ? (
                <>
                  <IconCheck size={16} aria-hidden="true" />
                  <span className="unseen">done</span>
                </>
              ) : null}
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Details({ planner }: { readonly planner: Planner }) {
  const { selected: task, timerTask } = planner
  return (
    <section className={styles.details} aria-labelledby="details-title">
      {task === undefined ? (
        <p className={styles.empty} id="details-title">
          Select a task to turn the ring to it.
        </p>
      ) : (
        <>
          <h2 id="details-title">{task.title}</h2>
          <p>
            {categoryName(task.category)}, {duration(task.minutes)}
            {task.start === null ? "" : `, ${span(task.start, task.minutes)}`}
          </p>
          <div className={styles.detailActions}>
            {timerTask === undefined || timerTask.id === task.id || task.done ? null : (
              <DetailButton
                name="Focus on this"
                icon={<IconCirclePlus />}
                onClick={() => planner.start(task.id)}
              />
            )}
            <DetailButton
              name={task.done ? "Not done" : "Mark done"}
              icon={task.done ? <IconRotate /> : <IconCheck />}
              onClick={() => planner.toggleDone(task.id)}
            />
            <DetailButton
              name={task.start === null ? "Schedule" : "Move"}
              icon={<IconRotateClockwise2 />}
              onClick={() => planner.beginPlacing(task.id)}
            />
            <DetailButton name="Edit" icon={<IconPencil />} onClick={() => planner.edit(task.id)} />
            {task.start === null ? null : (
              <DetailButton
                name="Unschedule"
                icon={<IconArrowBackUp />}
                onClick={() => planner.unschedule(task.id)}
              />
            )}
            <DetailButton
              name="Remove"
              icon={<IconTrash />}
              onClick={() => planner.remove(task.id)}
            />
          </div>
        </>
      )}
    </section>
  )
}

function DetailButton({
  name,
  icon,
  onClick,
}: {
  readonly name: string
  readonly icon: ReactNode
  readonly onClick: () => void
}) {
  return (
    <button type="button" className={styles.detailButton} onClick={onClick}>
      <span aria-hidden="true">{icon}</span>
      {name}
    </button>
  )
}
